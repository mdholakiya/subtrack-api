# SubTrack SaaS API

A backend for subscription apps. Users sign up, pay for a Pro plan with Razorpay, and unlock Pro features.

> 🚧 Work in progress

## How it works

1. The user registers and logs in, and gets a JWT token.
2. The user picks a plan and pays on the Razorpay payment page.
3. Razorpay tells the API that the payment worked, and the user becomes **Pro**.
4. Pro users can open Pro-only routes.

## Tech stack

Node.js · Express · PostgreSQL (Supabase) · JWT · bcrypt · Razorpay · Zod · Swagger · Docker · AWS EC2

## API

| Method | Route | What it does |
|---|---|---|
| GET | `/health` | Checks that the server is running |
| POST | `/auth/register` | Creates an account |
| POST | `/auth/login` | Logs in and returns a token |
| GET | `/plans` | Lists the plans |
| POST | `/subscribe` | Starts a Razorpay subscription and returns a payment link |
| POST | `/webhook` | Receives payment updates from Razorpay |
| GET | `/me` | Returns the logged-in user and their subscription |
| GET | `/pro/reports` | Example route for Pro users only |
| GET | `/docs` | Interactive API docs (Swagger) |

## Run locally

```bash
npm install
cp .env.example .env    # add your own keys
npm run dev             # http://localhost:5000/health
```

API docs: http://localhost:5000/docs

## Run tests

Tests use a throwaway local Postgres, never your real database.

```bash
docker run -d --name subtrack-test-db -e POSTGRES_PASSWORD=postgres -p 127.0.0.1:5434:5432 postgres:16-alpine
# add TEST_DATABASE_URL from .env.example to your .env, then:
npm test
```

## Run with Docker

```bash
docker build -t subtrack-api .
docker run -d --name subtrack -p 5000:5000 --env-file .env subtrack-api
```

Before you start the server, run `db/schema.sql` in the Supabase SQL Editor.

## Live demo

Coming soon.

## License

[MIT](LICENSE) © mansidholakiya
