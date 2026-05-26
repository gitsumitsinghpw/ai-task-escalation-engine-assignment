'use strict';

const { Pool } = require('pg');

/**
 * Shared PostgreSQL connection pool.
 * All queries across the application use this single pool instance.
 * Max connections: 20 (prevents exhaustion on ECS multi-task deployment).
 */
const db = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 2000,
});

module.exports = db;
