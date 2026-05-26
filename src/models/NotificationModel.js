'use strict';

/**
 * @fileoverview Notification Model — database operations for notification records.
 */

const db = require('../config/database');

async function create({ id, escalationId, recipientId, channel, status }) {
  const result = await db.query(
    `INSERT INTO notifications (id, escalation_id, recipient_id, channel, status, created_at)
     VALUES ($1, $2, $3, $4, $5, NOW())
     RETURNING *`,
    [id, escalationId, recipientId, channel, status]
  );
  return result.rows[0];
}

async function updateStatus(id, status) {
  const sentAt = status === 'sent' ? 'NOW()' : 'NULL';
  const result = await db.query(
    `UPDATE notifications SET status = $1, sent_at = ${sentAt} WHERE id = $2 RETURNING *`,
    [status, id]
  );
  return result.rows[0];
}

module.exports = { create, updateStatus };
