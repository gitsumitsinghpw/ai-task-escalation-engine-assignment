'use strict';

/**
 * @fileoverview Escalation Controller — handles HTTP request/response
 * for all escalation-related endpoints.
 */

const { z } = require('zod');
const EscalationService = require('../services/escalationService');
const AuditLogger = require('../services/auditLogger');
const EscalationModel = require('../models/EscalationModel');

// ── Input Schemas ────────────────────────────────────────────────────────────

const createEscalationSchema = z.object({
  taskId: z.string().uuid('taskId must be a valid UUID'),
  reason: z.string().min(10).max(500),
  tier: z.enum(['L1', 'L2', 'L3']),
  escalatedToId: z.string().uuid('escalatedToId must be a valid UUID'),
});

const updateStatusSchema = z.object({
  status: z.enum(['open', 'resolved', 'overridden']),
  resolutionNote: z.string().max(500).optional(),
});

// ── Handlers ─────────────────────────────────────────────────────────────────

/**
 * POST /api/escalations
 * Creates a new escalation. Accessible by developer, manager, admin.
 */
async function createEscalation(req, res, next) {
  try {
    const parsed = createEscalationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0].message },
      });
    }

    const escalation = await EscalationService.createEscalation({
      ...parsed.data,
      actorId: req.user.id,
    });

    return res.status(201).json(escalation);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/escalations
 * Lists escalations with optional filters and pagination.
 */
async function listEscalations(req, res, next) {
  try {
    const { status, tier, taskId, page = 1, pageSize = 20 } = req.query;
    const filters = {};
    if (status) filters.status = status;
    if (tier) filters.tier = tier;
    if (taskId) filters.taskId = taskId;

    const { data, total } = await EscalationModel.findAll(filters, {
      page: Number(page),
      pageSize: Math.min(Number(pageSize), 100),
    });

    return res.json({
      data,
      meta: { total, page: Number(page), pageSize: Math.min(Number(pageSize), 100) },
    });
  } catch (err) {
    return next(err);
  }
}

/**
 * PATCH /api/escalations/:id/status
 * Updates escalation status. Accessible by manager and admin only.
 */
async function updateEscalationStatus(req, res, next) {
  try {
    const { id } = req.params;
    const parsed = updateStatusSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        error: { code: 'VALIDATION_ERROR', message: parsed.error.errors[0].message },
      });
    }

    const { status, resolutionNote } = parsed.data;
    const updated = await EscalationService.resolveEscalation(
      id,
      req.user.id,
      req.user.role,
      resolutionNote
    );

    return res.json(updated);
  } catch (err) {
    return next(err);
  }
}

/**
 * GET /api/escalations/:taskId/history
 * Returns audit history for a task's escalations. Manager and admin only.
 */
async function getEscalationHistory(req, res, next) {
  try {
    const { taskId } = req.params;
    const escalations = await EscalationModel.findByTaskId(taskId);
    if (!escalations || escalations.length === 0) {
      return res.status(404).json({
        error: { code: 'NOT_FOUND', message: `No escalations found for task ${taskId}` },
      });
    }

    // Aggregate history across all escalations for this task
    const historyPromises = escalations.map((e) => AuditLogger.getHistory(e.id));
    const historyArrays = await Promise.all(historyPromises);
    const history = historyArrays.flat().sort((a, b) => new Date(a.createdAt) - new Date(b.createdAt));

    return res.json({ data: history });
  } catch (err) {
    return next(err);
  }
}

module.exports = { createEscalation, listEscalations, updateEscalationStatus, getEscalationHistory };
