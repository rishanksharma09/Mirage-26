# Backend image. Build from the REPO ROOT (it needs shared/ and data/ too):
#   docker build -f server/Dockerfile -t mirage-server .
FROM node:22-alpine

WORKDIR /app

# Install only the server workspace's dependencies (the lockfile needs every workspace's package.json)
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --workspace=@mirage/server --omit=dev && npm cache clean --force

COPY shared/ shared/
COPY server/ server/
COPY data/ data/

WORKDIR /app/server
ENV NODE_ENV=production PORT=4000
EXPOSE 4000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:4000/api/health > /dev/null || exit 1

USER node
# Runs the TypeScript directly (also how @mirage/shared is loaded)
CMD ["node", "--import", "tsx", "src/index.ts"]
