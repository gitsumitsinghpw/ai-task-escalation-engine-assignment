'use strict';

/**
 * @fileoverview Notification Service — dispatches escalation notifications
 * across multiple channels: email (AWS SES), in-app (WebSocket), and Slack webhook.
 *
 * Each channel is implemented as an independent adapter. Failures in one
 * channel do not affect delivery on other channels.
 */

const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
const logger = require('../config/logger');
const NotificationModel = require('../models/NotificationModel');
const { v4: uuidv4 } = require('uuid');

const sesClient = new SESClient({ region: process.env.AWS_REGION || 'us-east-1' });

/**
 * Sends an escalation notification email via AWS SES.
 *
 * Constructs an HTML email using the escalation details and sends it to the
 * recipient. On failure, logs the error and updates the notification record
 * status to 'failed' — the error does not propagate to the caller.
 *
 * @param {string} recipientEmail - Destination email address.
 * @param {object} escalation - The escalation record with task and tier info.
 * @param {string} notificationId - Pre-generated UUID for the notification record.
 * @returns {Promise<void>}
 */
async function sendEmailNotification(recipientEmail, escalation, notificationId) {
  const subject = `[Powerweave] Escalation Alert — Tier ${escalation.tier}`;
  const htmlBody = `
    <h2>Task Escalation Notice</h2>
    <p><strong>Escalation ID:</strong> ${escalation.id}</p>
    <p><strong>Task ID:</strong> ${escalation.taskId}</p>
    <p><strong>Tier:</strong> ${escalation.tier}</p>
    <p><strong>Reason:</strong> ${escalation.reason}</p>
    <p><strong>Created:</strong> ${new Date(escalation.createdAt).toUTCString()}</p>
    <hr/>
    <p>Please log in to Powerweave to review and act on this escalation.</p>
  `;

  const command = new SendEmailCommand({
    Source: process.env.SES_FROM_EMAIL,
    Destination: { ToAddresses: [recipientEmail] },
    Message: {
      Subject: { Data: subject, Charset: 'UTF-8' },
      Body: { Html: { Data: htmlBody, Charset: 'UTF-8' } },
    },
  });

  try {
    await sesClient.send(command);
    await NotificationModel.updateStatus(notificationId, 'sent');
    logger.info('Email notification sent', { notificationId, recipientEmail });
  } catch (err) {
    await NotificationModel.updateStatus(notificationId, 'failed');
    logger.error('Email notification failed', { notificationId, error: err.message });
  }
}

/**
 * Sends an escalation alert to a configured Slack channel via incoming webhook.
 *
 * Uses Block Kit formatting for readable, structured messages. On HTTP failure,
 * logs the error without rethrowing — Slack delivery is best-effort.
 *
 * @param {object} escalation - The escalation record.
 * @param {string} notificationId - Pre-generated UUID for the notification record.
 * @returns {Promise<void>}
 */
async function sendSlackNotification(escalation, notificationId) {
  const webhookUrl = process.env.SLACK_WEBHOOK_URL;
  if (!webhookUrl) {
    logger.warn('SLACK_WEBHOOK_URL not configured — skipping Slack notification');
    return;
  }

  const payload = {
    blocks: [
      {
        type: 'header',
        text: { type: 'plain_text', text: `⚠️ Escalation Alert — Tier ${escalation.tier}` },
      },
      {
        type: 'section',
        fields: [
          { type: 'mrkdwn', text: `*Task ID:*\n${escalation.taskId}` },
          { type: 'mrkdwn', text: `*Tier:*\n${escalation.tier}` },
          { type: 'mrkdwn', text: `*Status:*\n${escalation.status}` },
          { type: 'mrkdwn', text: `*Reason:*\n${escalation.reason}` },
        ],
      },
    ],
  };

  try {
    const response = await fetch(webhookUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Slack responded with HTTP ${response.status}`);
    }

    await NotificationModel.updateStatus(notificationId, 'sent');
    logger.info('Slack notification sent', { notificationId });
  } catch (err) {
    await NotificationModel.updateStatus(notificationId, 'failed');
    logger.error('Slack notification failed', { notificationId, error: err.message });
  }
}

/**
 * Dispatches notifications across all requested channels concurrently.
 *
 * Creates a `notifications` record for each channel before dispatching, so
 * failures are always traceable even if the delivery function throws.
 *
 * @param {object} escalation - The escalation object including recipient details.
 * @param {string[]} channels - Array of channel names: 'email', 'inapp', 'slack'.
 * @returns {Promise<Array<{channel: string, notificationId: string}>>}
 *          Array of dispatched channel + notificationId pairs.
 */
async function dispatchAll(escalation, channels) {
  const dispatches = channels.map(async (channel) => {
    const notificationId = uuidv4();

    // Create a pending record before attempting delivery
    await NotificationModel.create({
      id: notificationId,
      escalationId: escalation.id,
      recipientId: escalation.escalatedToId,
      channel,
      status: 'pending',
    });

    if (channel === 'email') {
      // In production, fetch recipientEmail from Users table via escalation.escalatedToId
      const recipientEmail = escalation.recipientEmail || process.env.FALLBACK_NOTIFY_EMAIL;
      await sendEmailNotification(recipientEmail, escalation, notificationId);
    } else if (channel === 'slack') {
      await sendSlackNotification(escalation, notificationId);
    } else if (channel === 'inapp') {
      // In-app notifications are broadcast via WebSocket in app.js
      // The notification record itself serves as the in-app inbox entry
      await NotificationModel.updateStatus(notificationId, 'sent');
      logger.info('In-app notification record created', { notificationId });
    }

    return { channel, notificationId };
  });

  return Promise.all(dispatches);
}

module.exports = { sendEmailNotification, sendSlackNotification, dispatchAll };
