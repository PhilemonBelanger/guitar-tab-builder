# Guitar Tab Builder task runner.
# Run `just` with no args to list available recipes.

set shell := ["powershell.exe", "-NoProfile", "-Command"]

# Show available recipes.
default:
    @just --list

# Install npm dependencies locally.
install:
    npm install

# Run the dev server locally (no Docker).
dev:
    npm run dev

# Run the tab parser/renderer round-trip test.
test:
    npm test

# Build the production static site into ./dist.
build:
    npm run build

# Preview the production build locally.
preview:
    npm run preview

# Build and start the app via Docker Compose (http://localhost:5173).
up:
    docker compose up --build

# Alias for `up`.
run:
    docker compose up --build

# Stop and remove Docker Compose containers.
down:
    docker compose down

# Build the production Docker image (nginx-served static site).
docker-build:
    docker build --target prod -t guitar-tab-builder:latest .

# Deploy ./dist to GitHub Pages.
deploy: build
    npm run deploy

# Remove build output and dependencies.
clean:
    if (Test-Path dist) { Remove-Item -Recurse -Force dist }
    if (Test-Path node_modules) { Remove-Item -Recurse -Force node_modules }
