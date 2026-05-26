'use strict';

/**
 * @fileoverview Application-level custom error classes.
 * Provides typed errors that the global error handler maps to HTTP status codes.
 */

class AppError extends Error {
  constructor(message, code, statusCode) {
    super(message);
    this.name = this.constructor.name;
    this.code = code;
    this.statusCode = statusCode;
  }
}

class UnauthorizedError extends AppError {
  constructor(message, code) { super(message, code, 401); }
}

class ForbiddenError extends AppError {
  constructor(message, code) { super(message, code, 403); }
}

class EscalationNotFoundError extends AppError {
  constructor(message, code) { super(message, code, 404); }
}

class EscalationConflictError extends AppError {
  constructor(message, code) { super(message, code, 409); }
}

module.exports = { AppError, UnauthorizedError, ForbiddenError, EscalationNotFoundError, EscalationConflictError };
