'use strict';

// Tasks affected: TASK 8A

const Product = require('../models/Product');
const logger = require('../config/logger');
const statsCache = require('./statsCache');

const LOW_STOCK_THRESHOLD = 3;
const CACHE_KEY = 'lowStock';

/**
 * Returns products that have at least one size with stock <= LOW_STOCK_THRESHOLD (and > 0).
 * Results are cached for 5 minutes to avoid excessive DB queries on every admin page load.
 *
 * @returns {Promise<Array<{ name: string, sizes: Array<{ size: string, quantity: number }> }>>}
 */
const getCachedLowStockProducts = async () => {
  const cached = await statsCache.get(CACHE_KEY, statsCache.CACHE_TTL_MS.lowStock);
  if (cached) return cached;

  try {
    const items = await Product.find({
      sizes: { $elemMatch: { quantity: { $lte: LOW_STOCK_THRESHOLD, $gt: 0 } } },
    })
      .select('name sizes')
      .lean();

    await statsCache.set(CACHE_KEY, items);
    logger.info('inventoryAlertService: cache refreshed', { count: items.length });
    return items;
  } catch (err) {
    logger.error('inventoryAlertService: failed to fetch low-stock products', { error: err.message });
    const stale = await statsCache.get(CACHE_KEY, Infinity);
    return stale || []; // return stale on error
  }
};

/**
 * Invalidates the low-stock cache.
 * Call this after any stock-modifying operation (e.g. after order is created or product is updated).
 */
const invalidateCache = () => statsCache.invalidate(CACHE_KEY);

module.exports = { getCachedLowStockProducts, invalidateCache };
