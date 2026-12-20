FROM node:22-bookworm-slim AS deps
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
COPY package*.json .
RUN if test -f package-lock.json; then npm ci; else npm install; fi
FROM deps AS build
COPY . .
RUN npm run build
FROM node:22-bookworm-slim
WORKDIR /app
ENV HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
COPY --from=build /app/.next/standalone ./
COPY --from=build /app/.next/static ./.next/static
USER node
CMD ["node","server.js"]
