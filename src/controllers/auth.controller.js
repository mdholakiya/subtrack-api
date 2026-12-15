const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');

const signToken = (userId) =>
  jwt.sign({ id: userId }, process.env.JWT_SECRET, { expiresIn: '7d' });

// req.body is already checked and cleaned by validate() (see validation/schemas.js)

exports.register = async (req, res) => {
  const { name, email, password } = req.body;
  const passwordHash = await bcrypt.hash(password, 10);

  try {
    const { rows } = await pool.query(
      `insert into users (name, email, password_hash)
       values ($1, $2, $3)
       returning id, name, email, is_pro, created_at`,
      [name, email, passwordHash]
    );
    const user = rows[0];
    res.status(201).json({ token: signToken(user.id), user });
  } catch (err) {
    if (err.code === '23505') // unique email already exists
      return res.status(409).json({ error: 'Email already registered' });
    throw err;
  }
};

exports.login = async (req, res) => {
  const { email, password } = req.body;

  const { rows } = await pool.query(
    'select id, name, email, is_pro, created_at, password_hash from users where email = $1',
    [email]
  );
  const found = rows[0];

  const ok = found && (await bcrypt.compare(password, found.password_hash));
  if (!ok) return res.status(401).json({ error: 'Invalid email or password' });

  const { password_hash, ...user } = found; // never send the hash back
  res.json({ token: signToken(user.id), user });
};
