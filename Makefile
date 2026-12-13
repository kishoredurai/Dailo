# Dailo developer commands. Everything runs inside Docker; no local Node.js needed.

DOCKER   ?= $(shell command -v docker 2>/dev/null || echo $(HOME)/.docker/bin/docker)
COMPOSE  := $(DOCKER) compose
RUN      := $(COMPOSE) run --rm app
RUN_NODB := $(COMPOSE) run --rm --no-deps app

.DEFAULT_GOAL := help
.PHONY: help env up down logs ps sh install npm lint typecheck build

help: ## Show available commands
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

env: ## Create .env with freshly generated secrets
	$(RUN_NODB) node scripts/generate-env.mjs

up: ## Start Postgres and the Next.js dev server on http://localhost:3000
	$(COMPOSE) up -d --build
	@echo "Dailo is starting on http://localhost:3000 (run 'make logs' to follow output)"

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

build: ## Create a production build
	$(RUN) npm run build
