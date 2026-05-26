'use strict';

/**
 * @fileoverview Escalation Service — core business logic for the
 * Smart Task Escalation Engine.
 *
 * Responsibilities:
 *  - Create escalation records (with duplicate-open-escalation guard)
 *  - Advance an escalation to the next tier (L1 → L2 → L3)
 *  - Resolve or override an escalation
 *  - Emit domain events consumed by the notification and audit modules
 */

const { v4: uuidv4 } = require('uuid');
const EscalationModel = require('../models/EscalationModel');
const AuditLogger = require('./auditLogger');
const NotificationService = require('./notificationService');
const { EscalationConflictError, EscalationNotFoundError, ForbiddenError } = require('../config/errors');

/** Ordered tier progression used for automatic tier advancement. */
const TIER_ORDER = ['L1', 'L2', 'L3'];

/**
 * Determines the next escalation tier in the hierarchy.
 *
 * Returns `null` when the escalation is already at the highest tier (L3),
 * indicating no further auto-escalation is possible and a manual override
 * must be triggered instead.
 *
 * @param {string} currentTier - The current tier ('L1', 'L2', or 'L3').
 * @returns {string|null} The next tier string, or null if already at L3.
 */
function getNextTier(currentTier) {
  const index = TIER_ORDER.indexOf(currentTier);
  if (index === -1 || index === TIER_ORDER.length - 1) return null;
  return TIER_ORDER[index + 1];
}

/**
 * Creates a new escalation for an overdue or flagged task.
 *
 * Guards against duplicate open escalations by checking for any existing
 * record with status 'open' for the same task before inserting.
 *
 * @param {object} params
 * @param {string} params.taskId - UUID of the task being escalated.
 * @param {string} params.reason - Human-readable reason for escalation (10–500 chars).
 * @param {string} params.tier - Initial escalation tier ('L1', 'L2', or 'L3').
 * @param {string} params.actorId - UUID of the user creating the escalation.
 * @param {string} params.escalatedToId - UUID of the manager receiving the escalation.
 * @returns {Promise<object>} The newly created escalation record.
 * @throws {EscalationConflictError} If an open escalation already exists for the task.
 */
async function createEscalation({ taskId, reason, tier, actorId, escalatedToId }) {
  if (!TIER_ORDER.includes(tier)) {
    throw new Error(`Invalid tier: ${tier}. Must be one of ${TIER_ORDER.join(', ')}`);
  }

  // Guard: prevent duplicate open escalations for the same task
  const existing = await EscalationModel.findOpenByTaskId(taskId);
  if (existing) {
    throw new EscalationConflictError(
      `An open escalation already exists for task ${taskId}`,
      'ESCALATION_CONFLICT'
    );
  }

  const escalation = await EscalationModel.create({
    id: uuidv4(),
    taskId,
    escalatedById: actorId,
    escalatedToId,
    tier,
    status: 'open',
    reason,
  });

  // Log to immutable audit trail
  await AuditLogger.logEvent({
    escalationId: escalation.id,
    actorId,
    action: 'created',
    previousState: null,
    newState: { status: 'open', tier },
  });

  // Dispatch notifications asynchronously — does not block the response
  NotificationService.dispatchAll(escalation, ['email', 'inapp', 'slack']).catch((err) => {
    // Notification failure must not break the escalation flow
    console.error('[EscalationService] Notification dispatch failed', { escalationId: escalation.id, error: err.message });
  });

  return escalation;
}

/**
 * Resolves an open escalation, marking it as completed.
 *
 * Only users with the `manager` or `admin` role may resolve escalations.
 * Resolution is recorded in the audit log with the actor's ID.
 *
 * @param {string} escalationId - UUID of the escalation to resolve.
 * @param {string} actorId - UUID of the user performing the resolution.
 * @param {string} actorRole - Role of the actor ('manager' or 'admin').
 * @param {string} [resolutionNote] - Optional explanation of how the issue was resolved.
 * @returns {Promise<object>} The updated escalation record.
 * @throws {ForbiddenError} If the actor lacks resolution permission.
 * @throws {EscalationNotFoundError} If no escalation exists for the given ID.
 */
async function resolveEscalation(escalationId, actorId, actorRole, resolutionNote) {
  if (!['manager', 'admin'].includes(actorRole)) {
    throw new ForbiddenError('Only managers and admins can resolve escalations', 'FORBIDDEN');
  }

  const escalation = await EscalationModel.findById(escalationId);
  if (!escalation) {
    throw new EscalationNotFoundError(`Escalation ${escalationId} not found`, 'NOT_FOUND');
  }

  const previousState = { status: escalation.status, tier: escalation.tier };
  const updated = await EscalationModel.updateStatus(escalationId, 'resolved', resolutionNote);

  await AuditLogger.logEvent({
    escalationId,
    actorId,
    action: 'resolved',
    previousState,
    newState: { status: 'resolved', tier: escalation.tier },
  });

  return updated;
}

/**
 * Advances an escalation to the next tier in the hierarchy (L1 → L2 → L3).
 *
 * Called by the scheduler when an escalation remains unresolved past the
 * tier-specific SLA threshold. If the escalation is already at L3,
 * a critical alert is raised instead and the tier is not changed.
 *
 * @param {string} escalationId - UUID of the escalation to advance.
 * @param {string} actorId - UUID of the actor requesting the advancement (system or admin).
 * @returns {Promise<object>} The updated escalation record.
 * @throws {EscalationNotFoundError} If the escalation does not exist.
 */
async function escalateToNextTier(escalationId, actorId) {
  const escalation = await EscalationModel.findById(escalationId);
  if (!escalation) {
    throw new EscalationNotFoundError(`Escalation ${escalationId} not found`, 'NOT_FOUND');
  }

  const nextTier = getNextTier(escalation.tier);
  if (!nextTier) {
    // Already at L3 — log critical event; no further tier advancement possible
    await AuditLogger.logEvent({
      escalationId,
      actorId,
      action: 'escalated',
      previousState: { tier: escalation.tier },
      newState: { tier: escalation.tier, note: 'MAX_TIER_REACHED' },
    });
    return escalation;
  }

  const previousState = { tier: escalation.tier, status: escalation.status };
  const updated = await EscalationModel.updateTier(escalationId, nextTier);

  await AuditLogger.logEvent({
    escalationId,
    actorId,
    action: 'escalated',
    previousState,
    newState: { tier: nextTier, status: 'open' },
  });

  // Notify the new tier manager
  NotificationService.dispatchAll(updated, ['email', 'slack']).catch((err) => {
    console.error('[EscalationService] Tier-advance notification failed', { escalationId, error: err.message });
  });

  return updated;
}

module.exports = { createEscalation, resolveEscalation, escalateToNextTier, getNextTier };
