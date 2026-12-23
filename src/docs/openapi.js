const { z } = require('zod');
const { registerSchema, loginSchema, subscribeSchema } = require('../validation/schemas');

// turn our zod rules into Swagger schemas, so docs and validation never disagree
const fromZod = (schema, example) => {
  const s = z.toJSONSchema(schema, { io: 'input', target: 'openapi-3.0' });
  if (s.properties?.email) s.properties.email.format = 'email';
  return { ...s, example };
};

const json = (schema) => ({ content: { 'application/json': { schema } } });
const ref = (name) => ({ $ref: `#/components/schemas/${name}` });
const err = (description) => ({ description, ...json(ref('Error')) });
const validationErr = { description: 'Validation failed', ...json(ref('ValidationError')) };
const auth = [{ bearerAuth: [] }];

module.exports = {
  openapi: '3.0.3',
  info: {
    title: 'SubTrack SaaS API',
    version: '1.0.0',
    description: 'Subscription backend: JWT auth, plans, Razorpay payments and Pro-only access.',
  },
  servers: [{ url: '/' }],
  components: {
    securitySchemes: { bearerAuth: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } },
    schemas: {
      RegisterBody: fromZod(registerSchema, { name: 'Asha', email: 'asha@example.com', password: 'Secret123!' }),
      LoginBody: fromZod(loginSchema, { email: 'asha@example.com', password: 'Secret123!' }),
      SubscribeBody: fromZod(subscribeSchema, { planId: 1 }),
      User: {
        type: 'object', properties: {
          id: { type: 'string', format: 'uuid' }, name: { type: 'string' },
          email: { type: 'string', format: 'email' }, is_pro: { type: 'boolean' },
          created_at: { type: 'string', format: 'date-time' }
        }
      },
      AuthResponse: { type: 'object', properties: { token: { type: 'string' }, user: ref('User') } },
      Plan: {
        type: 'object', properties: {
          id: { type: 'integer' }, name: { type: 'string' }, description: { type: 'string' },
          amount: { type: 'integer', description: 'In paise (49900 = ₹499)' },
          currency: { type: 'string', example: 'inr' },
          interval: { type: 'string', enum: ['month', 'year'] }
        }
      },
      Subscription: {
        type: 'object', nullable: true, properties: {
          id: { type: 'string' }, status: { type: 'string' }, plan: { type: 'string' },
          interval: { type: 'string' },
          current_period_end: { type: 'string', format: 'date-time', nullable: true }
        }
      },
      Error: { type: 'object', properties: { error: { type: 'string' } } },
      ValidationError: {
        type: 'object', properties: {
          error: { type: 'string', example: 'Validation failed' },
          details: {
            type: 'array', items: {
              type: 'object', properties: {
                field: { type: 'string' }, message: { type: 'string' }
              }
            }
          }
        }
      },
    },
  },
  paths: {
    '/health': {
      get: {
        tags: ['Health'], summary: 'Check the server is running',
        responses: { 200: { description: 'OK', ...json({ type: 'object', properties: { status: { type: 'string', example: 'ok' } } }) } }
      }
    },

    '/auth/register': {
      post: {
        tags: ['Auth'], summary: 'Create an account',
        requestBody: { required: true, ...json(ref('RegisterBody')) },
        responses: {
          201: { description: 'Account created', ...json(ref('AuthResponse')) },
          400: validationErr, 409: err('Email already registered'),
          429: err('Too many attempts (max 10 per 15 minutes)')
        }
      }
    },

    '/auth/login': {
      post: {
        tags: ['Auth'], summary: 'Log in and get a token',
        requestBody: { required: true, ...json(ref('LoginBody')) },
        responses: {
          200: { description: 'Logged in', ...json(ref('AuthResponse')) },
          400: validationErr, 401: err('Invalid email or password'),
          429: err('Too many attempts (max 10 per 15 minutes)')
        }
      }
    },

    '/plans': {
      get: {
        tags: ['Plans'], summary: 'List active plans',
        responses: { 200: { description: 'Plans', ...json({ type: 'object', properties: { plans: { type: 'array', items: ref('Plan') } } }) } }
      }
    },

    '/subscribe': {
      post: {
        tags: ['Billing'], summary: 'Start a subscription and get a Razorpay payment link',
        security: auth, requestBody: { required: true, ...json(ref('SubscribeBody')) },
        responses: {
          201: {
            description: 'Subscription created, open paymentUrl to pay', ...json({
              type: 'object', properties: {
                subscriptionId: { type: 'string' }, paymentUrl: { type: 'string', format: 'uri' }, status: { type: 'string', example: 'created' }
              }
            })
          },
          400: validationErr, 401: err('Login required'), 404: err('Plan not found'),
          409: err('You are already Pro'), 502: err('Payment provider error'), 503: err('Payments are not set up yet')
        }
      }
    },

    '/webhook': {
      post: {
        tags: ['Billing'], summary: 'Razorpay webhook (called by Razorpay, not by users)',
        parameters: [{ in: 'header', name: 'X-Razorpay-Signature', required: true, schema: { type: 'string' } }],
        requestBody: { required: true, ...json({ type: 'object' }) },
        responses: {
          200: { description: 'Event received' }, 400: err('Invalid signature or JSON'),
          503: err('Webhook is not set up yet')
        }
      }
    },

    '/me': {
      get: {
        tags: ['User'], summary: 'Get the logged-in user and their subscription', security: auth,
        responses: {
          200: { description: 'Current user', ...json({ type: 'object', properties: { user: ref('User'), subscription: ref('Subscription') } }) },
          401: err('Login required'), 404: err('User not found')
        }
      }
    },

    '/pro/reports': {
      get: {
        tags: ['Pro'], summary: 'Example Pro-only route', security: auth,
        responses: {
          200: { description: 'Report (Pro users only)' },
          401: err('Login required'), 403: err('Upgrade to Pro to access this')
        }
      }
    },
  },
};
