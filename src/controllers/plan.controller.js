const pool = require('../config/db');

exports.getPlans = async (req, res) => {
  const { rows } = await pool.query(
    `select id, name, description, amount, currency, interval
     from plans where is_active = true
     order by amount`
  );
  res.json({ plans: rows });
};
