'use strict';

/**
 * @fileoverview Audit Log Model — append-only database operations for the
 * escalation audit trail. No UPDATE or DELETE methods are intentionally provided.
 */

const db = require('../config/database');

/**
 * Creates a new audit log entry. This is the only write operation permitted
 * on the audit_logs table — no update or delete methods exist in this model.
 *
 * @param {object} entry - Fields: id, escalationId, actorId, action, previousState, newState.
 * @returns {Promise<object>} The created audit log row.
 */
async function create({ id, escalationId, actorId, action, previousState, newState }) {
  const result = await db.query(
    `INSERT INTO audit_logs (id, escalation_id, actor_id, action, previous_state, new_state, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, NOW())
     RETURNING *`,
    [id, escalationId, actorId, action, JSON.stringify(previousState), JSON.stringify(newState)]
  );
  return result.rows[0];
}

/**
 * Retrieves all audit entries for a given escalation, ordered oldest-first.
 *
 * @param {string} escalationId - UUID of the escalation.
 * @returns {Promise<object[]>} Ordered array of audit log rows.
 */
async function findByEscalationId(escalationId) {
  const result = await db.query(
    'SELECT * FROM audit_logs WHERE escalation_id = $1 ORDER BY created_at ASC',
    [escalationId]
  );
  return result.rows;
}

module.exports = { create, findByEscalationId };
