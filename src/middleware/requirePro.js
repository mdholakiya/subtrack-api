const pool = require('../config/db');

// check the database, not the token: the token was made before the user paid
module.exports = async (req, res, next) => {
  const { rows } = await pool.query('select is_pro from users where id = $1', [req.user.id]);
  if (!rows[0]?.is_pro)
    return res.status(403).json({ error: 'Upgrade to Pro to access this' });
  next();
};
