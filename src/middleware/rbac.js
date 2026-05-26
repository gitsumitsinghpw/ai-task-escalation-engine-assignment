'use strict';

/**
 * @fileoverview Role-Based Access Control (RBAC) Middleware.
 *
 * Provides the `authorise` factory function that creates role-checking
 * middleware for protecting routes against unauthorised role access.
 */

const { ForbiddenError } = require('../config/errors');

/**
 * Creates an Express middleware that allows only users with one of the
 * specified roles to proceed past the guarded route.
 *
 * Must be used after the `authenticate` middleware, which attaches
 * `req.user` to the request.
 *
 * RBAC permission matrix:
 *  - admin:     full access
 *  - manager:   create, resolve, view escalations; view audit log
 *  - developer: create escalations; view own escalations
 *  - viewer:    read-only access to escalation list
 *
 * @param {...string} allowedRoles - One or more role strings that are permitted.
 * @returns {import('express').RequestHandler} Middleware that enforces role check.
 *
 * @example
 * // Only managers and admins can access this route
 * router.patch('/:id/status', authorise('manager', 'admin'), updateStatusHandler);
 */
function authorise(...allowedRoles) {
  return function rbacMiddleware(req, res, next) {
    const userRole = req.user && req.user.role;

    if (!userRole || !allowedRoles.includes(userRole)) {
      return next(
        new ForbiddenError(
          `Role '${userRole || 'unknown'}' is not permitted to perform this action`,
          'FORBIDDEN'
        )
      );
    }

    return next();
  };
}

module.exports = { authorise };
