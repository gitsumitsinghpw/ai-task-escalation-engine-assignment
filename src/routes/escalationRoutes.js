'use strict';

/**
 * @fileoverview Escalation Routes — maps HTTP methods and paths to controller handlers.
 */

const { Router } = require('express');
const { authorise } = require('../middleware/rbac');
const {
  createEscalation,
  listEscalations,
  updateEscalationStatus,
  getEscalationHistory,
} = require('../controllers/escalationController');

const router = Router();

// All routes require authentication (applied at app level)
// Role restrictions applied per-route below

router.post('/', authorise('developer', 'manager', 'admin'), createEscalation);
router.get('/', authorise('developer', 'manager', 'admin', 'viewer'), listEscalations);
router.patch('/:id/status', authorise('manager', 'admin'), updateEscalationStatus);
router.get('/:taskId/history', authorise('manager', 'admin'), getEscalationHistory);

module.exports = router;
