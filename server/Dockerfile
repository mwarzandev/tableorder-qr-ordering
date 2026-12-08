# TableOrder API (Node.js + Express + Socket.io)
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production

# Install only production dependencies (cached unless package files change)
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

COPY src ./src
# Folder for the embedded database, only used if DATABASE_URL is not set
RUN mkdir -p /app/data && chown node:node /app/data

USER node
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=5s --start-period=20s --retries=5 \
  CMD wget -qO- http://127.0.0.1:4000/api/health || exit 1
CMD ["node", "src/index.js"]
