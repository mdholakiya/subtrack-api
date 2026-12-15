const router = require('express').Router();
const auth = require('../middleware/auth');
const validate = require('../middleware/validate');
const { subscribeSchema } = require('../validation/schemas');
const { subscribe } = require('../controllers/subscribe.controller');

router.post('/', auth, validate(subscribeSchema), subscribe);

module.exports = router;
