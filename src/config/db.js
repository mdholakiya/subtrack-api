const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  // Supabase needs SSL; a local test Postgres doesn't have it
  ssl: process.env.DATABASE_SSL === 'false' ? false : { rejectUnauthorized: false },
});

// if Supabase drops an idle connection, log it instead of crashing the whole server
pool.on('error', (err) => console.error('Database pool error:', err.message));

module.exports = pool;
