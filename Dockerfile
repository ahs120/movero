# ─────────────────────────────────────────────────────────
# MoVero E-Commerce Backend — Production Dockerfile
# ─────────────────────────────────────────────────────────

FROM node:22-alpine

# Security: run as non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

WORKDIR /app

# Install dependencies first (Docker layer caching)
COPY package*.json ./
RUN npm ci --only=production && npm cache clean --force

# Copy application code
COPY . .

# Create upload directories (writable by appuser)
RUN mkdir -p uploads/payment-proofs uploads/waybills public/uploads/items public/uploads/products \
    && chown -R appuser:appgroup uploads public/uploads

# Switch to non-root user
USER appuser

EXPOSE 5000

# Health check
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget --no-verbose --tries=1 --spider http://localhost:5000/ || exit 1

CMD ["node", "server.js"]
