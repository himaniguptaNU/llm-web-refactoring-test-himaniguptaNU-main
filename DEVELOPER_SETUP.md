# Developer Setup Guide

## Prerequisites

- Node.js v22+ — `node --version`
- pnpm — `npm install -g pnpm`
- Git

## First-time setup

```bash
# 1. Clone and install
git clone <repo-url> && cd llm-web-refactoring-test-himaniguptaNU-main
pnpm install

# 2. Set required environment variables
cp apps/api/.env.example apps/api/.env
# Edit apps/api/.env and set GRPC_JWT_SECRET:
#   openssl rand -hex 32

# 3. Generate proto types, migrations, seed DB
pnpm proto:generate
pnpm db:migrate
pnpm db:seed

# 4. Start all services
pnpm dev
```

## Service URLs

| Service   | URL                        |
|-----------|----------------------------|
| User App  | http://localhost:3000      |
| Admin App | http://localhost:3002      |
| API       | http://localhost:3001      |

## Test accounts (after seed)

- `alice@test.com` / `password123`
- `admin@chirp.com` / `admin123`

## Common commands

```bash
pnpm typecheck        # Type check all packages
pnpm lint             # Lint all packages
pnpm test:unit        # Run unit tests
pnpm test:e2e         # Run E2E tests (requires services running)
pnpm build            # Build all packages
```

## Reset environment

```bash
pnpm clean && rm -f chirp.db
pnpm install && pnpm proto:generate && pnpm db:migrate && pnpm db:seed
```
