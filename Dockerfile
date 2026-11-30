# syntax=docker/dockerfile:1
#
# One-command demo image for PreDoc.
#
# The app is a fully static, offline bundle: the interview engine, the question sets and the
# hospital roster are all compiled into the client (see apps/patient-web/src/engine/). There is
# no backend, no database and no outbound network call, so the image needs no API keys, no
# secrets and no .env file to start and show its main screen.

# ---- build ----------------------------------------------------------------
FROM node:26-alpine AS build
WORKDIR /app

# Copy only the manifests first so `npm ci` is cached and does not re-run on every source edit.
COPY package.json package-lock.json ./
COPY apps/demo-web/package.json       apps/demo-web/
COPY apps/patient-web/package.json    apps/patient-web/
COPY apps/doctor-web/package.json     apps/doctor-web/
COPY packages/api-types/package.json  packages/api-types/
RUN npm ci

# demo-web compiles apps/patient-web and apps/doctor-web straight from source
# (see apps/demo-web/src/entries/), so the whole workspace has to be present.
COPY . .
RUN npm run build -w @predoc/demo-web

# ---- runtime --------------------------------------------------------------
FROM nginx:1.27-alpine AS runtime

# /h/{slug}, /s/{id} and /doctor are client-side routes; nginx has to fall back to index.html
# for them instead of returning 404.
COPY docker/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/demo-web/dist /usr/share/nginx/html

EXPOSE 3000

HEALTHCHECK --interval=10s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -q -O /dev/null http://127.0.0.1:3000/ || exit 1

CMD ["nginx", "-g", "daemon off;"]
