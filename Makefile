# Dailo developer commands. Everything runs inside Docker; no local Node.js needed.

DOCKER   ?= $(shell command -v docker 2>/dev/null || echo $(HOME)/.docker/bin/docker)
COMPOSE  := $(DOCKER) compose
PROD     := $(COMPOSE) -f docker-compose.prod.yml
RUN      := $(COMPOSE) run --rm app
RUN_NODB := $(COMPOSE) run --rm --no-deps app

.DEFAULT_GOAL := help
.PHONY: help env admin-password up restart down logs ps sh install npm lint typecheck test test-integration build icons db-generate db-migrate db-push db-studio db-shell prod-up prod-down prod-logs

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

env: ## Create .env with freshly generated secrets and the admin's email and password
	$(RUN_NODB) node scripts/generate-env.mjs

admin-password: ## Set the admin's email and password in .env (stores a hash), then run make restart
	$(RUN_NODB) node scripts/admin-password.mjs

up: ## Start Postgres and the Next.js dev server on http://localhost:3000
	$(COMPOSE) up -d --build
	@echo "Dailo is starting on http://localhost:3000 (run 'make logs' to follow output)"

restart: ## Restart the app so it reads .env again
	$(COMPOSE) up -d --force-recreate app

down: ## Stop all containers
	$(COMPOSE) down

logs: ## Follow the app logs
	$(COMPOSE) logs -f app

ps: ## List running containers
	$(COMPOSE) ps

sh: ## Open a shell in a fresh app container
	$(RUN_NODB) bash

install: ## Install npm dependencies
	$(RUN_NODB) npm install

npm: ## Run any npm command, e.g. make npm args="install zod"
	$(RUN_NODB) npm $(args)

lint: ## Run ESLint
	$(RUN_NODB) npm run lint

typecheck: ## Type-check the project
	$(RUN_NODB) npm run typecheck

test: ## Run unit tests
	$(RUN_NODB) npm test

test-integration: ## Run database tests against a separate dailo_test database
	$(RUN) npm run test:integration

build: ## Create a production build (checks Cache Components rules)
	$(COMPOSE) run --rm --no-deps -e NODE_ENV=production app npm run build

icons: ## Regenerate the favicon and PWA icons from the logo
	$(RUN_NODB) npm run icons

db-generate: ## Generate a SQL migration from src/db/schema.ts
	$(RUN_NODB) npm run db:generate

db-migrate: ## Apply pending migrations (also runs on 'make up')
	$(RUN) npm run db:migrate

db-push: ## Push the schema straight to the database (prototyping)
	$(RUN) npm run db:push

db-studio: ## Open Drizzle Studio at https://local.drizzle.studio
	$(COMPOSE) run --rm -p 4983:4983 app npm run db:studio

db-shell: ## Open psql in the Postgres container
	$(COMPOSE) exec db psql -U dailo -d dailo

prod-up: ## Build and start the production stack (docker-compose.prod.yml)
	$(PROD) up -d --build
	@echo "Dailo (production) is starting on http://localhost:3000"

prod-down: ## Stop the production stack
	$(PROD) down

prod-logs: ## Follow the production app logs
	$(PROD) logs -f app
