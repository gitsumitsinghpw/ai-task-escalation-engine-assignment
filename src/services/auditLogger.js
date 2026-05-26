'use strict';

/**
 * @fileoverview Audit Logger Service — records every escalation state transition
 * to an immutable, append-only audit log.
 *
 * Design principles:
 *  - INSERT only: no UPDATE or DELETE operations are ever performed on audit records.
 *  - The PostgreSQL database role used in production has no UPDATE/DELETE grants
 *    on the audit_logs table, enforcing immutability at the DB layer.
 *  - Every call to logEvent is awaited; audit logging failure is propagated
 *    to the caller to prevent silent data loss.
 */

const { v4: uuidv4 } = require('uuid');
const AuditLogModel = require('../models/AuditLogModel');
const logger = require('../config/logger');

/** Enumeration of valid audit actions to prevent typos and ensure consistency. */
const VALID_ACTIONS = Object.freeze(['created', 'escalated', 'resolved', 'overridden']);

/**
 * Records a single escalation state-change event in the immutable audit log.
 *
 * Stores both the previous and new states as JSONB for full diff visibility.
 * The actor may be a human user (e.g. a manager resolving) or the system
 * scheduler (identified by the system user UUID from config).
 *
 * @param {object} params
 * @param {string} params.escalationId - UUID of the escalation being logged.
 * @param {string} params.actorId - UUID of the user or system performing the action.
 * @param {string} params.action - One of: 'created', 'escalated', 'resolved', 'overridden'.
 * @param {object|null} params.previousState - State snapshot before the change (null for 'created').
 * @param {object} params.newState - State snapshot after the change.
 * @returns {Promise<object>} The created audit log entry.
 * @throws {Error} If the action is not a recognised audit action.
 * @throws {Error} If the database insert fails (propagated to caller).
 */
async function logEvent({ escalationId, actorId, action, previousState, newState }) {
  if (!VALID_ACTIONS.includes(action)) {
    throw new Error(`Invalid audit action: "${action}". Must be one of: ${VALID_ACTIONS.join(', ')}`);
  }

  const entry = await AuditLogModel.create({
    id: uuidv4(),
    escalationId,
    actorId,
    action,
    previousState: previousState ?? null,
    newState,
  });

  logger.info('Audit event logged', {
    auditLogId: entry.id,
    escalationId,
    action,
    actorId,
  });

  return entry;
}

/**
 * Retrieves the complete ordered audit trail for a given escalation.
 *
 * Returns events in ascending chronological order (oldest first), providing
 * a complete history of every state transition the escalation has undergone.
 *
 * @param {string} escalationId - UUID of the escalation to retrieve history for.
 * @returns {Promise<object[]>} Array of audit log entries ordered by `created_at ASC`.
 */
async function getHistory(escalationId) {
  return AuditLogModel.findByEscalationId(escalationId);
}

module.exports = { logEvent, getHistory, VALID_ACTIONS };
