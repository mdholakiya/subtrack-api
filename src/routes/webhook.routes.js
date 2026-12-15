const router = require('express').Router();
const { handleWebhook } = require('../controllers/webhook.controller');

router.post('/', handleWebhook);

module.exports = router;
