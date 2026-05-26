'use strict';

/**
 * @fileoverview Unit tests for EscalationService.
 *
 * Tests cover: valid creation, duplicate-open guard, invalid tier,
 * valid resolution, forbidden resolution, tier advancement, L3 ceiling.
 *
 * Pattern: Arrange → Act → Assert (AAA)
 * All DB and service dependencies are mocked at the module level.
 * No real database connections are made.
 */

jest.mock('../src/models/EscalationModel');
jest.mock('../src/services/auditLogger');
jest.mock('../src/services/notificationService');

const EscalationModel = require('../src/models/EscalationModel');
const AuditLogger = require('../src/services/auditLogger');
const NotificationService = require('../src/services/notificationService');
const {
  createEscalation,
  resolveEscalation,
  escalateToNextTier,
  getNextTier,
} = require('../src/services/escalationService');
const {
  EscalationConflictError,
  EscalationNotFoundError,
  ForbiddenError,
} = require('../src/config/errors');

// ── Fixtures ─────────────────────────────────────────────────────────────────

const TASK_ID = 'aaaa0000-0000-0000-0000-000000000001';
const ACTOR_ID = 'bbbb0000-0000-0000-0000-000000000002';
const MANAGER_ID = 'cccc0000-0000-0000-0000-000000000003';

const escalationFixture = {
  id: 'dddd0000-0000-0000-0000-000000000004',
  taskId: TASK_ID,
  escalatedById: ACTOR_ID,
  escalatedToId: MANAGER_ID,
  tier: 'L1',
  status: 'open',
  reason: 'Task overdue by 48 hours',
  createdAt: new Date().toISOString(),
  resolvedAt: null,
};

// ── Setup ─────────────────────────────────────────────────────────────────────

beforeEach(() => {
  jest.clearAllMocks();
  AuditLogger.logEvent.mockResolvedValue({});
  NotificationService.dispatchAll.mockResolvedValue([]);
});

// ── createEscalation ─────────────────────────────────────────────────────────

describe('createEscalation()', () => {
  test('creates an escalation when no open escalation exists for the task', async () => {
    // Arrange
    EscalationModel.findOpenByTaskId.mockResolvedValue(null);
    EscalationModel.create.mockResolvedValue(escalationFixture);

    // Act
    const result = await createEscalation({
      taskId: TASK_ID,
      reason: 'Task overdue by 48 hours',
      tier: 'L1',
      actorId: ACTOR_ID,
      escalatedToId: MANAGER_ID,
    });

    // Assert
    expect(result).toEqual(escalationFixture);
    expect(EscalationModel.create).toHaveBeenCalledTimes(1);
    expect(AuditLogger.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'created', previousState: null })
    );
  });

  test('throws EscalationConflictError when an open escalation already exists', async () => {
    // Arrange
    EscalationModel.findOpenByTaskId.mockResolvedValue(escalationFixture);

    // Act
    const act = () => createEscalation({
      taskId: TASK_ID,
      reason: 'Task overdue by 48 hours',
      tier: 'L1',
      actorId: ACTOR_ID,
      escalatedToId: MANAGER_ID,
    });

    // Assert
    await expect(act()).rejects.toThrow(EscalationConflictError);
    expect(EscalationModel.create).not.toHaveBeenCalled();
  });

  test('throws Error when tier is invalid', async () => {
    // Arrange
    EscalationModel.findOpenByTaskId.mockResolvedValue(null);

    // Act
    const act = () => createEscalation({
      taskId: TASK_ID,
      reason: 'Some reason here',
      tier: 'L9', // invalid
      actorId: ACTOR_ID,
      escalatedToId: MANAGER_ID,
    });

    // Assert
    await expect(act()).rejects.toThrow('Invalid tier: L9');
    expect(EscalationModel.findOpenByTaskId).not.toHaveBeenCalled();
  });

  test('dispatches notifications after successful creation', async () => {
    // Arrange
    EscalationModel.findOpenByTaskId.mockResolvedValue(null);
    EscalationModel.create.mockResolvedValue(escalationFixture);

    // Act
    await createEscalation({
      taskId: TASK_ID,
      reason: 'Task overdue by 48 hours',
      tier: 'L1',
      actorId: ACTOR_ID,
      escalatedToId: MANAGER_ID,
    });

    // Assert — dispatchAll is called (async, fire-and-forget)
    // Allow micro-task queue to flush
    await Promise.resolve();
    expect(NotificationService.dispatchAll).toHaveBeenCalledWith(
      escalationFixture,
      ['email', 'inapp', 'slack']
    );
  });
});

// ── resolveEscalation ────────────────────────────────────────────────────────

describe('resolveEscalation()', () => {
  test('resolves an escalation when actor is a manager', async () => {
    // Arrange
    EscalationModel.findById.mockResolvedValue(escalationFixture);
    const resolved = { ...escalationFixture, status: 'resolved', resolvedAt: new Date().toISOString() };
    EscalationModel.updateStatus.mockResolvedValue(resolved);

    // Act
    const result = await resolveEscalation(
      escalationFixture.id,
      ACTOR_ID,
      'manager',
      'Task completed by assignee'
    );

    // Assert
    expect(result.status).toBe('resolved');
    expect(AuditLogger.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'resolved' })
    );
  });

  test('throws ForbiddenError when actor role is developer', async () => {
    // Arrange — no DB calls expected; role check happens first
    // Act
    const act = () => resolveEscalation(escalationFixture.id, ACTOR_ID, 'developer');

    // Assert
    await expect(act()).rejects.toThrow(ForbiddenError);
    expect(EscalationModel.findById).not.toHaveBeenCalled();
  });

  test('throws EscalationNotFoundError when escalation does not exist', async () => {
    // Arrange
    EscalationModel.findById.mockResolvedValue(null);

    // Act
    const act = () => resolveEscalation('nonexistent-id', ACTOR_ID, 'admin');

    // Assert
    await expect(act()).rejects.toThrow(EscalationNotFoundError);
  });
});

// ── escalateToNextTier ───────────────────────────────────────────────────────

describe('escalateToNextTier()', () => {
  test('advances tier from L1 to L2', async () => {
    // Arrange
    EscalationModel.findById.mockResolvedValue({ ...escalationFixture, tier: 'L1' });
    EscalationModel.updateTier.mockResolvedValue({ ...escalationFixture, tier: 'L2' });

    // Act
    const result = await escalateToNextTier(escalationFixture.id, ACTOR_ID);

    // Assert
    expect(result.tier).toBe('L2');
    expect(EscalationModel.updateTier).toHaveBeenCalledWith(escalationFixture.id, 'L2');
  });

  test('does not advance tier when already at L3 (ceiling reached)', async () => {
    // Arrange
    EscalationModel.findById.mockResolvedValue({ ...escalationFixture, tier: 'L3' });

    // Act
    const result = await escalateToNextTier(escalationFixture.id, ACTOR_ID);

    // Assert — tier unchanged, no updateTier call, audit event logged
    expect(result.tier).toBe('L3');
    expect(EscalationModel.updateTier).not.toHaveBeenCalled();
    expect(AuditLogger.logEvent).toHaveBeenCalledWith(
      expect.objectContaining({ newState: expect.objectContaining({ note: 'MAX_TIER_REACHED' }) })
    );
  });
});

// ── getNextTier (unit) ────────────────────────────────────────────────────────

describe('getNextTier()', () => {
  test.each([
    ['L1', 'L2'],
    ['L2', 'L3'],
    ['L3', null],
  ])('returns %s → %s', (input, expected) => {
    expect(getNextTier(input)).toBe(expected);
  });

  test('returns null for an unrecognised tier', () => {
    expect(getNextTier('L0')).toBeNull();
  });
});
