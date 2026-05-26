'use strict';

/**
 * @fileoverview Unit tests for AuditLogger service.
 *
 * Tests cover: valid event logging, invalid action rejection,
 * null previousState for 'created' events, history retrieval ordering.
 *
 * Pattern: Arrange → Act → Assert (AAA)
 * AuditLogModel is mocked — no real database calls.
 */

jest.mock('../src/models/AuditLogModel');
jest.mock('../src/config/logger', () => ({
  info: jest.fn(),
  error: jest.fn(),
}));

const AuditLogModel = require('../src/models/AuditLogModel');
const { logEvent, getHistory, VALID_ACTIONS } = require('../src/services/auditLogger');

// ── Fixtures ─────────────────────────────────────────────────────────────────

const ESCALATION_ID = 'esc-0000-0000-0000-000000000001';
const ACTOR_ID = 'user-0000-0000-0000-000000000002';

const auditEntryFixture = {
  id: 'audit-0000-0000-0000-000000000003',
  escalationId: ESCALATION_ID,
  actorId: ACTOR_ID,
  action: 'created',
  previousState: null,
  newState: { status: 'open', tier: 'L1' },
  createdAt: new Date().toISOString(),
};

beforeEach(() => {
  jest.clearAllMocks();
  AuditLogModel.create.mockResolvedValue(auditEntryFixture);
});

// ── logEvent ──────────────────────────────────────────────────────────────────

describe('logEvent()', () => {
  test('creates an audit log entry with correct fields for a created event', async () => {
    // Arrange
    const params = {
      escalationId: ESCALATION_ID,
      actorId: ACTOR_ID,
      action: 'created',
      previousState: null,
      newState: { status: 'open', tier: 'L1' },
    };

    // Act
    const result = await logEvent(params);

    // Assert
    expect(AuditLogModel.create).toHaveBeenCalledTimes(1);
    expect(AuditLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        escalationId: ESCALATION_ID,
        actorId: ACTOR_ID,
        action: 'created',
        previousState: null,
        newState: { status: 'open', tier: 'L1' },
      })
    );
    expect(result).toEqual(auditEntryFixture);
  });

  test('creates an audit log entry for a resolved event with previousState', async () => {
    // Arrange
    const resolvedEntry = { ...auditEntryFixture, action: 'resolved' };
    AuditLogModel.create.mockResolvedValue(resolvedEntry);

    // Act
    const result = await logEvent({
      escalationId: ESCALATION_ID,
      actorId: ACTOR_ID,
      action: 'resolved',
      previousState: { status: 'open', tier: 'L1' },
      newState: { status: 'resolved', tier: 'L1' },
    });

    // Assert
    expect(result.action).toBe('resolved');
    expect(AuditLogModel.create).toHaveBeenCalledWith(
      expect.objectContaining({
        previousState: { status: 'open', tier: 'L1' },
        newState: { status: 'resolved', tier: 'L1' },
      })
    );
  });

  test('throws an error when action is not a valid audit action', async () => {
    // Arrange
    const invalidParams = {
      escalationId: ESCALATION_ID,
      actorId: ACTOR_ID,
      action: 'deleted', // not a valid action
      previousState: null,
      newState: {},
    };

    // Act
    const act = () => logEvent(invalidParams);

    // Assert
    await expect(act()).rejects.toThrow('Invalid audit action: "deleted"');
    expect(AuditLogModel.create).not.toHaveBeenCalled();
  });

  test.each(VALID_ACTIONS)('accepts valid action: %s', async (action) => {
    // Arrange + Act
    await logEvent({
      escalationId: ESCALATION_ID,
      actorId: ACTOR_ID,
      action,
      previousState: null,
      newState: { status: 'open' },
    });

    // Assert
    expect(AuditLogModel.create).toHaveBeenCalled();
  });

  test('generates a unique ID for each audit entry', async () => {
    // Arrange
    const ids = new Set();
    AuditLogModel.create.mockImplementation(({ id }) => Promise.resolve({ ...auditEntryFixture, id }));

    // Act — create 3 audit entries
    for (let i = 0; i < 3; i++) {
      const entry = await logEvent({
        escalationId: ESCALATION_ID,
        actorId: ACTOR_ID,
        action: 'created',
        previousState: null,
        newState: {},
      });
      ids.add(entry.id);
    }

    // Assert — all IDs are unique (uuidv4 used)
    expect(ids.size).toBe(3);
  });
});

// ── getHistory ────────────────────────────────────────────────────────────────

describe('getHistory()', () => {
  test('returns all audit entries for the given escalationId', async () => {
    // Arrange
    const entries = [
      { ...auditEntryFixture, action: 'created' },
      { ...auditEntryFixture, id: 'audit-0002', action: 'escalated' },
      { ...auditEntryFixture, id: 'audit-0003', action: 'resolved' },
    ];
    AuditLogModel.findByEscalationId.mockResolvedValue(entries);

    // Act
    const result = await getHistory(ESCALATION_ID);

    // Assert
    expect(result).toHaveLength(3);
    expect(result[0].action).toBe('created');
    expect(AuditLogModel.findByEscalationId).toHaveBeenCalledWith(ESCALATION_ID);
  });

  test('returns empty array when no audit entries exist', async () => {
    // Arrange
    AuditLogModel.findByEscalationId.mockResolvedValue([]);

    // Act
    const result = await getHistory('nonexistent-esc-id');

    // Assert
    expect(result).toEqual([]);
  });
});
