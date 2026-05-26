'use strict';

/**
 * @fileoverview Express application bootstrap for the Smart Task Escalation Engine.
 * Configures middleware, routes, WebSocket server, and error handling.
 */

const express = require('express');
const cors = require('cors');
const { createServer } = require('http');
const WebSocket = require('ws');
const escalationRoutes = require('./routes/escalationRoutes');
const notificationRoutes = require('./routes/notificationRoutes');
const { errorHandler } = require('./middleware/errorHandler');
const { authenticate } = require('./middleware/auth');
const { initScheduler } = require('./scheduler/overdueTaskScheduler');
const logger = require('./config/logger');

const app = express();
const httpServer = createServer(app);

// ── Middleware ──────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(cors({
  origin: process.env.ALLOWED_ORIGIN || 'http://localhost:3000',
  credentials: true,
}));

// ── Health check (public) ───────────────────────────────────────────────────
app.get('/health', (_req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// ── API Routes (protected) ─────────────────────────────────────────────────
app.use('/api/escalations', authenticate, escalationRoutes);
app.use('/api/notifications', authenticate, notificationRoutes);

// ── Global Error Handler ────────────────────────────────────────────────────
app.use(errorHandler);

// ── WebSocket Server (authenticated) ───────────────────────────────────────
const wss = new WebSocket.Server({ server: httpServer, path: '/ws' });

wss.on('connection', (ws, req) => {
  logger.info('WebSocket client connected', { ip: req.socket.remoteAddress });
  ws.on('error', (err) => logger.error('WebSocket error', { error: err.message }));
});

/**
 * Broadcasts an escalation event to all connected WebSocket clients.
 * Used by the escalation service after a new escalation is created.
 *
 * @param {object} payload - The event payload to broadcast.
 * @param {string} payload.type - Event type, e.g. 'escalation.created'.
 * @param {object} payload.data - The escalation object.
 */
function broadcastEscalationEvent(payload) {
  const message = JSON.stringify(payload);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
}

// ── Scheduler Initialisation ────────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  initScheduler();
  logger.info('Overdue task scheduler started');
}

module.exports = { app, httpServer, broadcastEscalationEvent };
