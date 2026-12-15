const { Pool } = require('pg');

const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ssl: { rejectUnauthorized: false } // Supabase needs SSL
});

// if Supabase drops an idle connection, log it instead of crashing the whole server
pool.on('error', (err) => console.error('Database pool error:', err.message));

module.exports = pool;
