'use strict';

/**
 * @fileoverview Unit tests for NotificationService.
 *
 * Tests cover: email dispatch success, email dispatch failure (SES error),
 * Slack dispatch success, Slack missing webhook (skipped gracefully),
 * dispatchAll multi-channel, in-app notification record creation.
 *
 * Pattern: Arrange → Act → Assert (AAA)
 * AWS SES and fetch are mocked — no real HTTP calls.
 */

jest.mock('@aws-sdk/client-ses');
jest.mock('../src/models/NotificationModel');
jest.mock('../src/config/logger', () => ({
  info: jest.fn(),
  warn: jest.fn(),
  error: jest.fn(),
}));

const { SESClient, SendEmailCommand } = require('@aws-sdk/client-ses');
const NotificationModel = require('../src/models/NotificationModel');
const { sendEmailNotification, sendSlackNotification, dispatchAll } = require('../src/services/notificationService');

// ── Fixtures ─────────────────────────────────────────────────────────────────

const escalationFixture = {
  id: 'esc-uuid-001',
  taskId: 'task-uuid-001',
  escalatedToId: 'user-uuid-manager',
  tier: 'L1',
  status: 'open',
  reason: 'Task overdue by 48 hours',
  recipientEmail: 'manager@powerweave.io',
  createdAt: new Date().toISOString(),
};

// ── Setup ─────────────────────────────────────────────────────────────────────

let sesSendMock;

beforeEach(() => {
  jest.clearAllMocks();
  process.env.SES_FROM_EMAIL = 'noreply@powerweave.io';
  process.env.SLACK_WEBHOOK_URL = 'https://hooks.slack.com/services/TEST/TEST/TEST';

  // Mock SES send method
  sesSendMock = jest.fn().mockResolvedValue({ MessageId: 'ses-msg-001' });
  SESClient.prototype.send = sesSendMock;

  NotificationModel.create.mockResolvedValue({ id: 'notif-001' });
  NotificationModel.updateStatus.mockResolvedValue({});
});

// ── sendEmailNotification ─────────────────────────────────────────────────────

describe('sendEmailNotification()', () => {
  test('sends email via SES and updates notification status to sent', async () => {
    // Arrange
    const notificationId = 'notif-email-001';

    // Act
    await sendEmailNotification('manager@powerweave.io', escalationFixture, notificationId);

    // Assert
    expect(sesSendMock).toHaveBeenCalledTimes(1);
    expect(sesSendMock).toHaveBeenCalledWith(expect.any(SendEmailCommand));
    expect(NotificationModel.updateStatus).toHaveBeenCalledWith(notificationId, 'sent');
  });

  test('marks notification as failed when SES throws an error', async () => {
    // Arrange
    sesSendMock.mockRejectedValue(new Error('SES quota exceeded'));
    const notificationId = 'notif-email-fail';

    // Act
    await sendEmailNotification('manager@powerweave.io', escalationFixture, notificationId);

    // Assert — should not throw; failure is handled internally
    expect(NotificationModel.updateStatus).toHaveBeenCalledWith(notificationId, 'failed');
  });
});

// ── sendSlackNotification ─────────────────────────────────────────────────────

describe('sendSlackNotification()', () => {
  beforeEach(() => {
    // Mock global fetch for Slack webhook
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
  });

  test('sends Slack webhook and updates notification status to sent', async () => {
    // Arrange
    const notificationId = 'notif-slack-001';

    // Act
    await sendSlackNotification(escalationFixture, notificationId);

    // Assert
    expect(global.fetch).toHaveBeenCalledWith(
      process.env.SLACK_WEBHOOK_URL,
      expect.objectContaining({ method: 'POST' })
    );
    expect(NotificationModel.updateStatus).toHaveBeenCalledWith(notificationId, 'sent');
  });

  test('marks notification as failed when Slack returns non-OK response', async () => {
    // Arrange
    global.fetch = jest.fn().mockResolvedValue({ ok: false, status: 500 });
    const notificationId = 'notif-slack-fail';

    // Act
    await sendSlackNotification(escalationFixture, notificationId);

    // Assert
    expect(NotificationModel.updateStatus).toHaveBeenCalledWith(notificationId, 'failed');
  });

  test('skips Slack notification when SLACK_WEBHOOK_URL is not configured', async () => {
    // Arrange
    delete process.env.SLACK_WEBHOOK_URL;

    // Act
    await sendSlackNotification(escalationFixture, 'notif-slack-skip');

    // Assert
    expect(global.fetch).not.toHaveBeenCalled();
    expect(NotificationModel.updateStatus).not.toHaveBeenCalled();
  });
});

// ── dispatchAll ───────────────────────────────────────────────────────────────

describe('dispatchAll()', () => {
  beforeEach(() => {
    global.fetch = jest.fn().mockResolvedValue({ ok: true });
  });

  test('creates notification records for each requested channel', async () => {
    // Arrange
    const channels = ['email', 'slack', 'inapp'];

    // Act
    await dispatchAll(escalationFixture, channels);

    // Assert
    expect(NotificationModel.create).toHaveBeenCalledTimes(3);
    const createCalls = NotificationModel.create.mock.calls;
    const createdChannels = createCalls.map((call) => call[0].channel);
    expect(createdChannels).toEqual(expect.arrayContaining(['email', 'slack', 'inapp']));
  });

  test('returns dispatched channel/notificationId pairs', async () => {
    // Arrange
    NotificationModel.create.mockImplementation(({ id }) => Promise.resolve({ id }));

    // Act
    const result = await dispatchAll(escalationFixture, ['email', 'slack']);

    // Assert
    expect(result).toHaveLength(2);
    expect(result[0]).toHaveProperty('channel');
    expect(result[0]).toHaveProperty('notificationId');
  });
});
