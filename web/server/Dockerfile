FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY . .
ENV NODE_ENV=production
EXPOSE 4000
HEALTHCHECK --interval=15s --timeout=3s --retries=5 CMD nc -z 127.0.0.1 4000 || exit 1
CMD ["node", "index.js"]
