# Builds both apps. Railway does not use this file: see docs/DEPLOYMENT.md.
FROM node:22-slim AS base
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1

FROM base AS api-build
COPY backend/package*.json ./
RUN npm ci
COPY backend/ ./
RUN npm run build && npm prune --omit=dev

FROM base AS api
ENV NODE_ENV=production
COPY --from=api-build /app/package.json ./
COPY --from=api-build /app/node_modules ./node_modules
COPY --from=api-build /app/dist ./dist
USER node
# Without a JWT_SECRET, a new one is made at each start, which signs everyone out.
CMD ["sh", "-c", "export JWT_SECRET=\"${JWT_SECRET:-$(node -p 'crypto.randomBytes(48).toString(\"hex\")')}\"; exec node dist/main"]

FROM base AS web-build
COPY frontend/package*.json ./
RUN npm ci
COPY frontend/ ./
# The address of the API is fixed when the web app is built.
ENV API_URL=http://api:4000
RUN npm run build && npm prune --omit=dev

FROM base AS web
ENV NODE_ENV=production API_URL=http://api:4000
COPY --from=web-build --chown=node:node /app ./
USER node
CMD ["npm", "run", "start"]
