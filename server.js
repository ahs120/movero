'use strict';

require('dotenv').config();

const express = require('express');
const path = require('path');
const fs = require('fs');
const mongoose = require('mongoose');
const cookieParser = require('cookie-parser');

const connectDB = require('./config/db');
const sessionMiddleware = require('./config/session');
const logger = require('./config/logger');
const seedAdmin = require('./seeders/adminSeeder');

const security = require('./middleware/security');
const { conditionalCsrf, attachCsrfToken, csrfErrorHandler } = require('./middleware/csrf');
const { requestLogger } = require('./middleware/requestLogger');
const errorHandler = require('./middleware/errorHandler');
const { getCachedLowStockProducts } = require('./services/inventoryAlertService');

// ── Route imports ──────────────────────────────────────
const adminAuthRoutes = require('./routes/adminAuth');
const dashboardRoutes = require('./routes/dashboard');
const analyticsRoutes = require('./routes/analytics');
const ordersRoutes = require('./routes/orders');
const inventoryRoutes = require('./routes/inventory');
const publicPageRoutes = require('./routes/publicPages');
const publicApiRoutes = require('./routes/publicApi');

const app = express();

// ── Ensure upload directories exist ───────────────────
['uploads/payment-proofs', 'uploads/waybills'].forEach((dir) => {
  fs.mkdirSync(path.join(__dirname, dir), { recursive: true });
});

// ── View engine ────────────────────────────────────────
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));
app.locals.formatNum = (n) => (Number(n) || 0).toLocaleString('en-US');
app.locals.safeJson = (data) =>
  JSON.stringify(data).replace(/<\/script>/gi, '<\\/script>').replace(/<!--/g, '<\\!--');

// ── Core middleware stack ──────────────────────────────
app.use(requestLogger);
app.use(security.attachNonce);
app.use(security.helmetMiddleware);
app.use(security.compression);
if (process.env.NODE_ENV === 'production') app.use(security.httpsRedirect);
app.use(security.corsMiddleware);
app.use(express.json({ limit: '10kb' }));
app.use(express.urlencoded({ extended: true }));
app.use(cookieParser());
app.use(security.mongoSanitize);
app.use(sessionMiddleware);
app.use(conditionalCsrf);
app.use(attachCsrfToken);

// ── Static files ───────────────────────────────────────
const staticOptions = {
  maxAge: '365d',
  etag: true,
};
app.use(express.static(path.join(__dirname, 'public'), staticOptions));
app.use('/uploads', express.static(path.join(__dirname, 'public', 'uploads'), staticOptions));

// ── Image fallback: serve placeholder when uploaded image is missing ──
// DB may reference files that no longer exist on disk (e.g. after migration).
// Instead of a 404, return the placeholder SVG so the UI never shows a broken image.
const PLACEHOLDER_IMG = path.join(__dirname, 'public', 'images', 'placeholder.svg');
app.use('/uploads', (req, res, next) => {
  const filePath = path.join(__dirname, 'public', 'uploads', req.path);
  fs.stat(filePath, (err) => {
    if (err) {
      // File not found — serve placeholder
      res.sendFile(PLACEHOLDER_IMG);
    } else {
      next();
    }
  });
});

// ── Health check ───────────────────────────────────────
app.get('/health', (req, res) => {
  const dbState = mongoose.connection.readyState;

  let redisState = 'unavailable';
  try {
    const { redis, redisEnabled } = require('./services/redisCache');
    if (!redisEnabled) redisState = 'disabled';
    else if (redis.status === 'ready') redisState = 'ok';
    else redisState = 'degraded';
  } catch {}

  const isOk = dbState === 1;
  res.status(isOk ? 200 : 503).json({
    status: isOk ? 'ok' : 'degraded',
    db: dbState === 1 ? 'connected' : 'disconnected',
    redis: redisState,
    uptime: Math.floor(process.uptime()),
    memory: {
      rss: Math.round(process.memoryUsage().rss / 1024 / 1024) + 'MB',
      heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + 'MB',
    },
    pid: process.pid,
  });
});

// ── Customer routes (before admin — order matters) ────
app.use('/order', publicPageRoutes);
app.use('/api/public', publicApiRoutes);

// ── Admin routes ───────────────────────────────────────
app.use('/dash-bord/login', security.loginLimiter);
app.use('/', adminAuthRoutes);
app.use('/', dashboardRoutes);
app.use('/', inventoryRoutes);
app.use('/', analyticsRoutes);
app.use('/', ordersRoutes);

// ── Low-stock alert injection (admin pages only) ───────
app.use(async (req, res, next) => {
  if (req.path.startsWith('/api/') || req.path === '/order' || req.path.startsWith('/order/'))
    return next();
  try {
    const lowStockItems = await getCachedLowStockProducts();
    res.locals.lowStockAlerts = lowStockItems;
    res.locals.lowStockCount = lowStockItems.reduce(
      (acc, p) => acc + p.sizes.filter((s) => s.quantity <= 3 && s.quantity > 0).length,
      0,
    );
  } catch {
    res.locals.lowStockAlerts = [];
    res.locals.lowStockCount = 0;
  }
  next();
});

// ── Error handlers ─────────────────────────────────────
app.use(csrfErrorHandler);
app.use((req, res) =>
  res.status(404).render('error', {
    title: 'Page Not Found',
    statusCode: 404,
    message: 'The page you are looking for does not exist.',
  }),
);
app.use(errorHandler);

// ── Bootstrap ─────────────────────────────────────────
const startServer = async () => {
  if (!process.env.SESSION_SECRET) throw new Error('FATAL: SESSION_SECRET not set');
  if (!process.env.JWT_SECRET) throw new Error('FATAL: JWT_SECRET not set');
  if (process.env.JWT_SECRET.length < 32) throw new Error('FATAL: JWT_SECRET too short (< 32 chars)');

  await connectDB();
  await seedAdmin();

  const fileValidator = require('./middleware/fileValidator');
  await fileValidator.init();

  // ── Initialise Redis cache layer ───────────────────────
  // Redis is optional — the app works without it (in-process cache fallback).
  // Only attempt connection if REDIS_URL is explicitly set or Redis is reachable.
  const statsCache = require('./services/statsCache');
  const redisEnabled = !!process.env.REDIS_URL;

  if (redisEnabled) {
    try {
      const redisCache = require('./services/redisCache');
      await redisCache.redis.connect();
      statsCache.init(redisCache);
      logger.info('Redis cache layer active');
    } catch (err) {
      logger.warn('Redis unavailable — falling back to in-process cache', { error: err.message });
      statsCache.init(null);
    }
  } else {
    // No REDIS_URL configured — skip Redis entirely, use in-process cache
    statsCache.init(null);
    logger.info('Redis not configured — using in-process cache');
  }

  const PORT = process.env.PORT || 5000;
  const server = app.listen(PORT, () => {
    logger.info(`Vero Server running on port ${PORT}`);
    console.warn(`\n🚀 Vero Server running on http://localhost:${PORT}`);
    console.warn(`📋 Admin Login:    http://localhost:${PORT}/dash-bord`);
    console.warn(`📊 Dashboard:      http://localhost:${PORT}/dashboard`);
    console.warn(`🛒 Customer Order: http://localhost:${PORT}/order\n`);

    // Signal PM2 that the process is ready (required with wait_ready: true)
    if (process.send) process.send('ready');
  });

  // ── Graceful shutdown ─────────────────────────────────
  const shutdown = (signal) => {
    logger.info(`${signal} received — shutting down gracefully`);
    server.close(() => {
      mongoose.disconnect();
      logger.info('All connections closed — exiting');
      process.exit(0);
    });
    // Force shutdown if connections don't close within 5s
    setTimeout(() => {
      logger.error('Forced shutdown — timed out waiting for connections');
      process.exit(1);
    }, 5000);
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));
};

// Guard: only auto-start when run directly (not when imported by tests)
if (require.main === module) {
  startServer().catch((err) => {
    logger.error('Failed to start server', { error: err.message });
    console.error('❌ Failed to start server:', err.message);
    process.exit(1);
  });
}

module.exports = app; // exported for tests
