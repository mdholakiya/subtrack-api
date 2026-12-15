const router = require('express').Router();
const auth = require('../middleware/auth');
const requirePro = require('../middleware/requirePro');

router.get('/reports', auth, requirePro, (req, res) => {
  res.json({
    report: {
      title: 'Monthly usage report',
      generatedAt: new Date().toISOString(),
      data: [
        { metric: 'Active projects', value: 12 },
        { metric: 'Tasks completed', value: 248 },
        { metric: 'Hours saved', value: 37 },
      ],
    },
  });
});

module.exports = router;
