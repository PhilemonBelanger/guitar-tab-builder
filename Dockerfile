# syntax=docker/dockerfile:1

# ---- base: shared node layer with deps installed ----
FROM node:22-alpine AS base
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .

# ---- dev: hot-reloading Vite server (used by docker compose) ----
FROM base AS dev
EXPOSE 5173
CMD ["npm", "run", "dev"]

# ---- build: produce static assets in /app/dist ----
FROM base AS build
RUN npm run build

# ---- prod: serve the built assets with nginx ----
FROM nginx:alpine AS prod
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
