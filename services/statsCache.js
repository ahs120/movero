'use strict';

const logger = require('../config/logger');
const { LRUCache } = require('lru-cache');

// ── Two-layer cache: Redis (primary) + in-process LRU (fallback) ──
// Redis is shared across all PM2 cluster workers.
// If Redis is unavailable, the in-process LRU provides a degraded fallback.
// LRU eviction prevents unbounded memory growth under load.

const CACHE_TTL_MS = {
  dashboard: 2 * 60 * 1000,  // 2 min — dashboard stats (near real-time feel)
  analytics: 5 * 60 * 1000,  // 5 min — heavier aggregations
  lowStock:  5 * 60 * 1000,  // 5 min — low-stock alerts
  financial: 5 * 60 * 1000,  // 5 min — financial stats
};

const _store = new LRUCache({
  max: 100,                                        // max 100 cache entries
  maxSize: 5 * 1024 * 1024,                       // 5 MB total memory budget
  sizeCalculation: (entry) => {
    try { return JSON.stringify(entry).length; }
    catch { return 1024; } // fallback size estimate
  },
  ttl: 5 * 60 * 1000,                             // 5 min default TTL
  allowStale: false,
});

let _redisCache = null;

/**
 * Initialise with Redis cache instance. Call once at startup.
 * If Redis is unavailable, pass null and the in-process fallback is used.
 * @param {object|null} redisCache — the redisCache module export
 */
const init = (redisCache) => {
  _redisCache = redisCache;
  if (redisCache) {
    logger.info('statsCache: Redis layer initialised');
  }
};

/**
 * Get cached value. Returns null on miss or expiry.
 * Checks Redis first, then falls back to in-process LRU.
 * @param {string} key
 * @param {number} ttlMs
 */
const get = async (key, ttlMs) => {
  // Layer 1: Redis (shared across all cluster workers)
  if (_redisCache) {
    try {
      const val = await _redisCache.get(key);
      if (val !== null) return val;
    } catch (err) {
      logger.warn('statsCache: Redis get failed, falling back to in-process', { key, error: err.message });
    }
  }

  // Layer 2: in-process fallback
  const entry = _store.get(key);
  if (!entry) return null;
  if (Date.now() - entry.ts > ttlMs) {
    _store.delete(key);
    return null;
  }
  return entry.value;
};

/**
 * Set cache entry in both Redis and in-process LRU.
 * @param {string} key
 * @param {*} value
 * @param {number} [ttlSec] — Redis TTL in seconds (default: 300)
 */
const set = async (key, value, ttlSec) => {
  // Save to Redis
  if (_redisCache) {
    try {
      const sec = ttlSec || 300;
      await _redisCache.set(key, value, sec);
    } catch (err) {
      logger.warn('statsCache: Redis set failed', { key, error: err.message });
    }
  }

  // Always save to in-process LRU as well
  _store.set(key, { value, ts: Date.now() });
};

/**
 * Invalidate one or more cache keys in both layers.
 * Call this after any write that changes order or product data.
 * @param {...string} keys
 */
const invalidate = async (...keys) => {
  // Invalidate in Redis
  if (_redisCache) {
    try {
      await _redisCache.invalidate(...keys);
    } catch (err) {
      logger.warn('statsCache: Redis invalidate failed', { error: err.message });
    }
  }

  // Invalidate in-process LRU
  keys.forEach((k) => {
    _store.delete(k);
    logger.debug(`statsCache: invalidated "${k}"`);
  });
};

/** Invalidate all dashboard-related keys at once. */
const invalidateDashboard = () =>
  invalidate('dashboard', 'analytics', 'orderStats', 'analyticsData', 'lowStock', 'financialStats');

module.exports = { init, get, set, invalidate, invalidateDashboard, CACHE_TTL_MS };
