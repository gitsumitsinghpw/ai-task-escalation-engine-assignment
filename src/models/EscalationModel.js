'use strict';

/**
 * @fileoverview Escalation Model — PostgreSQL query layer for escalation records.
 * All queries use parameterised placeholders to prevent SQL injection.
 */

const db = require('../config/database');

/**
 * Finds a single escalation by its primary key UUID.
 *
 * @param {string} id - UUID of the escalation.
 * @returns {Promise<object|null>} The escalation row, or null if not found.
 */
async function findById(id) {
  const result = await db.query(
    'SELECT * FROM escalations WHERE id = $1',
    [id]
  );
  return result.rows[0] || null;
}

/**
 * Finds an open escalation for a given task (used for duplicate guard).
 * "Open" means status = 'open'.
 *
 * @param {string} taskId - UUID of the task.
 * @returns {Promise<object|null>} The open escalation, or null if none exists.
 */
async function findOpenByTaskId(taskId) {
  const result = await db.query(
    "SELECT * FROM escalations WHERE task_id = $1 AND status = 'open' LIMIT 1",
    [taskId]
  );
  return result.rows[0] || null;
}

/**
 * Finds all escalations for a given task regardless of status.
 *
 * @param {string} taskId - UUID of the task.
 * @returns {Promise<object[]>} Array of escalation rows.
 */
async function findByTaskId(taskId) {
  const result = await db.query(
    'SELECT * FROM escalations WHERE task_id = $1 ORDER BY created_at DESC',
    [taskId]
  );
  return result.rows;
}

/**
 * Returns a paginated list of escalations with optional filters.
 *
 * @param {object} filters - Optional filter fields: status, tier, taskId.
 * @param {object} pagination - Pagination options: page, pageSize.
 * @returns {Promise<{data: object[], total: number}>}
 */
async function findAll(filters = {}, { page = 1, pageSize = 20 } = {}) {
  const conditions = [];
  const values = [];
  let idx = 1;

  if (filters.status) { conditions.push(`status = $${idx++}`); values.push(filters.status); }
  if (filters.tier) { conditions.push(`tier = $${idx++}`); values.push(filters.tier); }
  if (filters.taskId) { conditions.push(`task_id = $${idx++}`); values.push(filters.taskId); }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const offset = (page - 1) * pageSize;

  const [dataResult, countResult] = await Promise.all([
    db.query(`SELECT * FROM escalations ${where} ORDER BY created_at DESC LIMIT $${idx} OFFSET $${idx + 1}`,
      [...values, pageSize, offset]),
    db.query(`SELECT COUNT(*)::int AS total FROM escalations ${where}`, values),
  ]);

  return { data: dataResult.rows, total: countResult.rows[0].total };
}

/**
 * Creates a new escalation record.
 *
 * @param {object} escalation - Fields: id, taskId, escalatedById, escalatedToId, tier, status, reason.
 * @returns {Promise<object>} The created escalation row.
 */
async function create({ id, taskId, escalatedById, escalatedToId, tier, status, reason }) {
  const result = await db.query(
    `INSERT INTO escalations (id, task_id, escalated_by_id, escalated_to_id, tier, status, reason, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, NOW())
     RETURNING *`,
    [id, taskId, escalatedById, escalatedToId, tier, status, reason]
  );
  return result.rows[0];
}

/**
 * Updates the status of an escalation. Sets resolved_at timestamp when resolving.
 *
 * @param {string} id - UUID of the escalation.
 * @param {string} status - New status value.
 * @param {string} [resolutionNote] - Optional resolution note.
 * @returns {Promise<object>} The updated escalation row.
 */
async function updateStatus(id, status, resolutionNote) {
  const resolvedAt = status === 'resolved' ? 'NOW()' : 'NULL';
  const result = await db.query(
    `UPDATE escalations
     SET status = $1, resolution_note = $2, resolved_at = ${resolvedAt}, updated_at = NOW()
     WHERE id = $3
     RETURNING *`,
    [status, resolutionNote || null, id]
  );
  return result.rows[0];
}

/**
 * Updates the tier of an escalation (for tier advancement).
 *
 * @param {string} id - UUID of the escalation.
 * @param {string} tier - New tier value ('L1', 'L2', or 'L3').
 * @returns {Promise<object>} The updated escalation row.
 */
async function updateTier(id, tier) {
  const result = await db.query(
    'UPDATE escalations SET tier = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
    [tier, id]
  );
  return result.rows[0];
}

module.exports = { findById, findOpenByTaskId, findByTaskId, findAll, create, updateStatus, updateTier };
