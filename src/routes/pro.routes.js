const router = require('express').Router();
const auth = require('../middleware/auth');
const requirePro = require('../middleware/requirePro');
const { getReports } = require('../controllers/pro.controller');

router.get('/reports', auth, requirePro, getReports);

module.exports = router;
