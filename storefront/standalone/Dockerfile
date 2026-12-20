FROM node:24-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY catalog.cjs inventory.cjs images.cjs ./
COPY standalone/*.cjs ./standalone/
COPY standalone/migrations ./standalone/migrations/
RUN mkdir -p /app/media && chown node:node /app/media
USER node
EXPOSE 3000
CMD ["node", "standalone/server.cjs"]
