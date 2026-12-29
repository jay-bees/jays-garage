FROM node:22-alpine

ENV NODE_ENV=production
ENV PORT=2026
ENV DATA_DIR=/app/data

WORKDIR /app
COPY package.json ./
COPY src ./src
COPY public ./public

RUN mkdir -p /app/data && chown -R node:node /app
USER node

EXPOSE 2026
CMD ["node", "src/server.js"]
