# 1. Small official Node.js image (Linux)
FROM node:22-alpine

# 2. All app files live in /app inside the container
WORKDIR /app
ENV NODE_ENV=production

# 3. Install packages first (Docker caches this step if package files didn't change)
COPY package*.json ./
RUN npm ci --omit=dev

# 4. Copy only the app code
COPY src ./src

# 5. Don't run as root (safer)
USER node

# 6. The app listens on port 5000
EXPOSE 5000

# 7. Docker checks /health every 30s to know the app is alive
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s \
  CMD wget -qO- http://localhost:${PORT:-5000}/health || exit 1

# 8. Start the app
CMD ["node", "src/server.js"]
