const express = require('express');
const cors = require('cors');
const swaggerUi = require('swagger-ui-express');
const openapi = require('./docs/openapi');
const authRoutes = require('./routes/auth.routes');
const userRoutes = require('./routes/user.routes');
const planRoutes = require('./routes/plan.routes');
const subscribeRoutes = require('./routes/subscribe.routes');
const webhookRoutes = require('./routes/webhook.routes');
const proRoutes = require('./routes/pro.routes');
const notFound = require('./middleware/notFound');
const errorHandler = require('./middleware/errorHandler');

const app = express();
app.use(cors());

// webhook FIRST, with the raw body (needed for the signature check)
app.use('/webhook', express.raw({ type: '*/*' }), webhookRoutes);

app.use(express.json()); // all other routes get normal JSON

app.get('/health', (req, res) => res.json({ status: 'ok' }));
app.get('/docs.json', (req, res) => res.json(openapi));
app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi));
app.use('/auth', authRoutes);
app.use('/plans', planRoutes);
app.use('/subscribe', subscribeRoutes);
app.use('/pro', proRoutes);
app.use('/', userRoutes);

app.use(notFound);     // unknown URLs
app.use(errorHandler); // must be last

module.exports = app;
