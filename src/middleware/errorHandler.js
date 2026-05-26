'use strict';

/**
 * @fileoverview Global error handler middleware.
 * Maps AppError subclasses to appropriate HTTP responses.
 * Unrecognised errors are logged and returned as 500.
 */

const logger = require('./logger');
const { AppError } = require('./errors');

function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({
      error: { code: err.code, message: err.message },
    });
  }

  // Unexpected error — log full stack, return generic message
  logger.error('Unhandled error', { message: err.message, stack: err.stack });
  return res.status(500).json({
    error: { code: 'INTERNAL_ERROR', message: 'An unexpected error occurred' },
  });
}

module.exports = { errorHandler };
