'use strict';

/**
 * @fileoverview Overdue Task Scheduler — runs every 5 minutes to detect
 * tasks past their due date that do not yet have an open escalation,
 * and automatically creates L1 escalations for them.
 */

const cron = require('node-cron');
const db = require('../config/database');
const EscalationService = require('../services/escalationService');
const logger = require('../config/logger');

/** UUID representing the system actor in audit logs for scheduler-initiated events. */
const SYSTEM_ACTOR_ID = process.env.SYSTEM_USER_ID || '00000000-0000-0000-0000-000000000000';

/**
 * Queries for all overdue, unescalated tasks and creates L1 escalations.
 *
 * Uses a PostgreSQL advisory lock to prevent race conditions when multiple
 * ECS instances are running simultaneously. Only one instance will acquire
 * the lock per scheduler cycle; others skip gracefully.
 *
 * The query finds tasks where:
 *  - status = 'open' (not completed or cancelled)
 *  - due_date < NOW() (past due)
 *  - No open escalation exists for the task (LEFT JOIN / IS NULL)
 *
 * @returns {Promise<void>}
 */
async function runOverdueCheck() {
  const client = await db.connect();
  try {
    // Acquire advisory lock (key: 42 is arbitrary, consistent across instances)
    const lockResult = await client.query('SELECT pg_try_advisory_lock(42) AS acquired');
    if (!lockResult.rows[0].acquired) {
      logger.info('[Scheduler] Advisory lock not acquired — skipping this cycle');
      return;
    }

    const overdueQuery = `
      SELECT t.id AS task_id, t.assigned_to AS assignee_id, t.manager_id
      FROM tasks t
      LEFT JOIN escalations e ON e.task_id = t.id AND e.status = 'open'
      WHERE t.status = 'open'
        AND t.due_date < NOW()
        AND e.id IS NULL
    `;
    const { rows: overdueTasks } = await client.query(overdueQuery);
    logger.info(`[Scheduler] Found ${overdueTasks.length} overdue task(s) to escalate`);

    for (const task of overdueTasks) {
      try {
        await EscalationService.createEscalation({
          taskId: task.task_id,
          reason: 'Task is overdue — automatically escalated by system scheduler',
          tier: 'L1',
          actorId: SYSTEM_ACTOR_ID,
          escalatedToId: task.manager_id,
        });
        logger.info('[Scheduler] Auto-escalation created', { taskId: task.task_id });
      } catch (err) {
        // Log per-task failure but continue processing remaining tasks
        logger.error('[Scheduler] Failed to create escalation for task', {
          taskId: task.task_id,
          error: err.message,
        });
      }
    }
  } finally {
    // Always release the advisory lock and return the client to the pool
    await client.query('SELECT pg_advisory_unlock(42)');
    client.release();
  }
}

/**
 * Registers the cron job that calls `runOverdueCheck` every 5 minutes.
 * Should be called once during application startup.
 *
 * @returns {cron.ScheduledTask} The scheduled cron task (can be stopped in tests).
 */
function initScheduler() {
  return cron.schedule('*/5 * * * *', async () => {
    logger.info('[Scheduler] Overdue check started');
    try {
      await runOverdueCheck();
    } catch (err) {
      logger.error('[Scheduler] Overdue check failed', { error: err.message });
    }
    logger.info('[Scheduler] Overdue check completed');
  });
}

module.exports = { initScheduler, runOverdueCheck };
