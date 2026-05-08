'use strict';

const logger = require('../config/logger');

// ── TTL constants (match statsCache) ────────────────────
const CACHE_TTL_MS = {
  dashboard: 2 * 60 * 1000,
  analytics: 5 * 60 * 1000,
  lowStock: 5 * 60 * 1000,
  financial: 5 * 60 * 1000,
  products: 60 * 1000,
};

const CACHE_TTL_SEC = {
  dashboard: 120,
  analytics: 300,
  lowStock: 300,
  financial: 300,
  products: 60,
};

// ── Redis is optional — if REDIS_URL is not set, all ops are no-ops ────
const redisEnabled = !!process.env.REDIS_URL;
let redis = null;

if (redisEnabled) {
  const Redis = require('ioredis');

  // Rate-limited error logging (avoid log spam when Redis is down)
  let lastErrorLog = 0;
  const ERROR_LOG_INTERVAL = 30_000; // log at most once per 30 seconds

  redis = new Redis(process.env.REDIS_URL, {
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    enableReadyCheck: false,
    retryStrategy(times) {
      if (times > 10) {
        const now = Date.now();
        if (now - lastErrorLog > ERROR_LOG_INTERVAL) {
          logger.warn('Redis: giving up retries — running without cache', { attempts: times });
          lastErrorLog = now;
        }
        return null; // stop retrying
      }
      return Math.min(times * 200, 3000);
    },
  });

  redis.on('error', (err) => {
    const now = Date.now();
    if (now - lastErrorLog > ERROR_LOG_INTERVAL) {
      logger.warn('Redis connection error', { error: err.message });
      lastErrorLog = now;
    }
  });

  redis.on('connect', () => {
    logger.info('Redis connected');
  });
}

const get = async (key) => {
  if (!redis) return null;
  try {
    const val = await redis.get(`vero:${key}`);
    return val ? JSON.parse(val) : null;
  } catch (err) {
    logger.warn('redisCache.get failed — cache miss', { key, error: err.message });
    return null;
  }
};

const set = async (key, value, ttlSec = 300) => {
  if (!redis) return;
  try {
    await redis.set(`vero:${key}`, JSON.stringify(value), 'EX', ttlSec);
  } catch (err) {
    logger.warn('redisCache.set failed — non-fatal', { key, error: err.message });
  }
};

const invalidate = async (...keys) => {
  if (!redis) return;
  try {
    if (keys.length) {
      const redisKeys = keys.map((k) => `vero:${k}`);
      await redis.del(...redisKeys);
      logger.debug(`redisCache: invalidated ${keys.join(', ')}`);
    }
  } catch (err) {
    logger.warn('redisCache.invalidate failed', { error: err.message });
  }
};

const invalidateDashboard = () =>
  invalidate('dashboard', 'analytics', 'orderStats', 'analyticsData', 'lowStock', 'financialStats');

module.exports = {
  get,
  set,
  invalidate,
  invalidateDashboard,
  CACHE_TTL_MS,
  CACHE_TTL_SEC,
  redis,
  redisEnabled,
};
