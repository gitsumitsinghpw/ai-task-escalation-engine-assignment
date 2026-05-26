'use strict';

/**
 * @fileoverview JWT Authentication Middleware.
 *
 * Verifies the Bearer token in the Authorization header for every
 * protected route. Attaches the decoded payload to `req.user` on success.
 */

const jwt = require('jsonwebtoken');
const { UnauthorizedError } = require('../config/errors');

/**
 * Express middleware that validates a JWT Bearer token.
 *
 * Extracts the token from the `Authorization: Bearer <token>` header,
 * verifies its signature using RS256 (or HS256 in dev), and attaches the
 * decoded user payload to `req.user` for downstream use.
 *
 * Security notes:
 *  - Tokens are validated using the secret from environment (not hardcoded).
 *  - Expired tokens are rejected with TOKEN_EXPIRED code for client handling.
 *  - Invalid signatures are rejected with AUTH_INVALID.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
function authenticate(req, res, next) {
  const authHeader = req.headers['authorization'];
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new UnauthorizedError('Authorization header missing or malformed', 'AUTH_MISSING'));
  }

  const token = authHeader.slice(7); // Remove 'Bearer ' prefix

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    req.user = decoded; // { id, email, role, iat, exp }
    return next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new UnauthorizedError('Token has expired', 'TOKEN_EXPIRED'));
    }
    return next(new UnauthorizedError('Invalid token', 'AUTH_INVALID'));
  }
}

module.exports = { authenticate };
