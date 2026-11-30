#  PreDoc — static, offline, predetermined-data demo (no backend, no database, no network calls).
#  Run `make` or `make help` to see this list.

SHELL := /bin/bash

.DEFAULT_GOAL := help
.PHONY: help install demo run patient doctor lint typecheck test-e2e

help: ## Show this list
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN{FS=":.*?## "}{printf "  \033[36m%-14s\033[0m %s\n", $$1, $$2}'

install: ## Install JS dependencies (npm workspaces)
	npm install

demo: ## Run the combined demo UI (patient + doctor views, one site), on :5175
	npm run dev:demo

run: demo ## Alias for `demo` (there's no separate backend to start any more)

patient: ## Run the patient-only app alone, on :5173
	npm run dev:patient

doctor: ## Run the doctor-only app alone, on :5174 (still backend-dependent — see README)
	npm run dev:doctor

lint: ## Lint every app
	npm run lint -w @predoc/patient-web
	npm run lint -w @predoc/demo-web
	npm run lint -w @predoc/doctor-web

typecheck: ## Typecheck every app
	npm run typecheck -w @predoc/patient-web
	npm run typecheck -w @predoc/demo-web
	npm run typecheck -w @predoc/doctor-web

test-e2e: ## Run the Playwright e2e suites (patient-web direct + demo-web's scripted journey)
	npm run test:e2e -w @predoc/patient-web
	npm run test:e2e -w @predoc/demo-web
