'use strict';

/**
 * @fileoverview Unit tests for RBAC middleware (authorise factory).
 *
 * Tests cover: allowed role passes, forbidden role blocked,
 * missing role on req.user, missing req.user entirely.
 *
 * Pattern: Arrange → Act → Assert (AAA)
 * No database or external service calls.
 */

const { authorise } = require('../src/middleware/rbac');
const { ForbiddenError } = require('../src/config/errors');

// ── Helpers ───────────────────────────────────────────────────────────────────

/**
 * Creates a mock Express req object with a given user role.
 * @param {string|null} role - Role string or null to simulate missing role.
 */
function mockReq(role) {
  return { user: role ? { id: 'user-001', role } : null };
}

/** Mock Express res object — not used by RBAC middleware but required by interface. */
const mockRes = {};

// ── Tests ─────────────────────────────────────────────────────────────────────

describe('authorise() middleware', () => {
  test('calls next() without error when role is in allowed list', () => {
    // Arrange
    const middleware = authorise('manager', 'admin');
    const req = mockReq('manager');
    const next = jest.fn();

    // Act
    middleware(req, mockRes, next);

    // Assert
    expect(next).toHaveBeenCalledWith(); // called with no arguments = pass
    expect(next).toHaveBeenCalledTimes(1);
  });

  test('calls next() with ForbiddenError when role is not in allowed list', () => {
    // Arrange
    const middleware = authorise('manager', 'admin');
    const req = mockReq('developer');
    const next = jest.fn();

    // Act
    middleware(req, mockRes, next);

    // Assert
    expect(next).toHaveBeenCalledTimes(1);
    const error = next.mock.calls[0][0];
    expect(error).toBeInstanceOf(ForbiddenError);
    expect(error.statusCode).toBe(403);
  });

  test('calls next() with ForbiddenError when req.user is null', () => {
    // Arrange
    const middleware = authorise('manager');
    const req = { user: null };
    const next = jest.fn();

    // Act
    middleware(req, mockRes, next);

    // Assert
    const error = next.mock.calls[0][0];
    expect(error).toBeInstanceOf(ForbiddenError);
    expect(error.code).toBe('FORBIDDEN');
  });

  test('allows admin role when admin is in allowed list', () => {
    // Arrange
    const middleware = authorise('admin');
    const req = mockReq('admin');
    const next = jest.fn();

    // Act
    middleware(req, mockRes, next);

    // Assert
    expect(next).toHaveBeenCalledWith();
  });

  test('blocks viewer role from manager-only route', () => {
    // Arrange
    const middleware = authorise('manager', 'admin');
    const req = mockReq('viewer');
    const next = jest.fn();

    // Act
    middleware(req, mockRes, next);

    // Assert
    const error = next.mock.calls[0][0];
    expect(error).toBeInstanceOf(ForbiddenError);
    expect(error.message).toMatch(/viewer/);
  });

  test('error message includes the actual role for debugging', () => {
    // Arrange
    const middleware = authorise('admin');
    const req = mockReq('developer');
    const next = jest.fn();

    // Act
    middleware(req, mockRes, next);

    // Assert
    const error = next.mock.calls[0][0];
    expect(error.message).toContain('developer');
  });
});
