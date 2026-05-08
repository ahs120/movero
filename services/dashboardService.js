const CustomerOrder = require('../models/CustomerOrder');
const Product = require('../models/Product');
const Expense = require('../models/Expense');
const statsCache = require('./statsCache'); // TASK-09: stats caching

// ─────────────────────────────────────────────
// Category metadata — single source of truth
// ─────────────────────────────────────────────
const INVENTORY_CATEGORIES = [
  { slug: 'women',    label: 'حريمي' },
  { slug: 'men',      label: 'رجالي' },
  { slug: 'kids',     label: 'أطفال' },
  { slug: 'perfumes', label: 'عطور'  },
  { slug: 'sports',   label: 'رياضي' },
];

const VALID_CATEGORIES = new Set(INVENTORY_CATEGORIES.map((c) => c.slug));

/**
 * Returns order counts from CustomerOrder grouped by status.
 */
const getOrderStats = async () => {
  const cached = await statsCache.get('orderStats', statsCache.CACHE_TTL_MS.dashboard);
  if (cached) return cached;

  const results = await CustomerOrder.aggregate([
    {
      $group: {
        _id: '$status',
        count: { $sum: 1 },
      },
    },
  ]);

  const stats = {
    pending_review:      0,
    pending_preparation: 0,
    pending_delivery:    0,
    completed:           0,
  };

  results.forEach(row => {
    if (Object.prototype.hasOwnProperty.call(stats, row._id)) {
      stats[row._id] = row.count;
    }
  });

  await statsCache.set('orderStats', stats);
  return stats;
};

const getTodayOrderStats = async () => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date();
  endOfDay.setHours(23, 59, 59, 999);

  const results = await CustomerOrder.aggregate([
    { $match: { createdAt: { $gte: startOfDay, $lte: endOfDay } } },
    { $group: { _id: '$status', count: { $sum: 1 } } },
  ]);

  const stats = {
    pending_review: 0,
    pending_preparation: 0,
    pending_delivery: 0,
    completed: 0,
  };

  results.forEach(function(row) {
    if (Object.prototype.hasOwnProperty.call(stats, row._id)) {
      stats[row._id] = row.count;
    }
  });

  stats.total = stats.pending_review + stats.pending_preparation +
                stats.pending_delivery + stats.completed;
  return stats;
};

/**
 * Returns financial statistics (Revenue, Cost, Expenses, Profit).
 * Only uses 'completed' orders for financial calculations.
 */
const getFinancialStats = async () => {
  const cached = await statsCache.get('financialStats', statsCache.CACHE_TTL_MS.financial);
  if (cached) return cached;

  // 1. Revenue: sum of finalTotal for COMPLETED orders
  const revenuePipeline = [
    { $match: { status: 'completed' } },
    {
      $group: {
        _id: null,
        totalRevenue: { $sum: '$pricing.finalTotal' },
      },
    },
  ];

  // 2. Cost: sum of (items.costPrice * quantity) for all items in COMPLETED orders
  const costPipeline = [
    { $match: { status: 'completed' } },
    { $unwind: '$items' },
    {
      $group: {
        _id: null,
        totalCost: { 
          $sum: { $multiply: [{ $ifNull: ['$items.costPrice', 0] }, '$items.quantity'] } 
        }
      }
    }
  ];

  // 3. Expenses: sum of all records in Expense model
  const expensePipeline = [
    {
      $group: {
        _id: null,
        totalExpenses: { $sum: '$amount' }
      }
    }
  ];

  const [revRes, costRes, expRes] = await Promise.all([
    CustomerOrder.aggregate(revenuePipeline),
    CustomerOrder.aggregate(costPipeline),
    Expense.aggregate(expensePipeline)
  ]);

  const revenue  = revRes.length > 0  ? revRes[0].totalRevenue : 0;
  const cost     = costRes.length > 0 ? costRes[0].totalCost    : 0;
  const expenses = expRes.length > 0  ? expRes[0].totalExpenses : 0;
  const profit   = revenue - cost - expenses;

  // Breakdown of revenue by ALL statuses for the breakdown card
  const revenueByStatusResults = await CustomerOrder.aggregate([
    {
      $group: {
        _id: '$status',
        revenue: { $sum: '$pricing.finalTotal' }
      }
    }
  ]);

  const revenueByStatus = {
    pending_review:      0,
    pending_preparation: 0,
    pending_delivery:    0,
    completed:           0,
  };

  revenueByStatusResults.forEach(row => {
    if (Object.prototype.hasOwnProperty.call(revenueByStatus, row._id)) {
      revenueByStatus[row._id] = row.revenue;
    }
  });

  const result = {
    revenue,
    cost,
    expenses,
    profit,
    revenueByStatus
  };

  await statsCache.set('financialStats', result);
  return result;
};

/**
 * Returns the static list of inventory categories.
 */
const getInventoryCategories = () => INVENTORY_CATEGORIES;

/**
 * Legacy helper for dashboard
 */
const getExpensesTotal = async () => {
  const result = await Expense.aggregate([{ $group: { _id: null, total: { $sum: '$amount' } } }]);
  return result.length > 0 ? result[0].total : 0;
};

/**
 * Builds the complete analytics payload with optional date filtering.
 * @param {string|null} from - ISO date string YYYY-MM-DD (optional)
 * @param {string|null} to   - ISO date string YYYY-MM-DD (optional)
 */
const getAnalyticsData = async (from, to) => {
  // Only cache when no date filter (date-filtered queries are user-specific)
  const cacheKey = (from || to) ? null : 'analyticsData';
  if (cacheKey) {
    const cached = await statsCache.get(cacheKey, statsCache.CACHE_TTL_MS.analytics);
    if (cached) return cached;
  }

  const dateFilter = {};
  if (from) {
    const fromDate = new Date(from);
    fromDate.setUTCHours(0, 0, 0, 0);
    dateFilter.$gte = fromDate;
  }
  if (to) {
    const toDate = new Date(to);
    toDate.setUTCHours(23, 59, 59, 999);
    dateFilter.$lte = toDate;
  }
  const hasDateFilter = Object.keys(dateFilter).length > 0;
  const matchClause  = hasDateFilter ? { createdAt: dateFilter } : {};

  // Cancelled orders pipeline
  const cancelledPipeline = [
    { $match: { ...matchClause, status: 'cancelled' } },
    {
      $group: {
        _id: null,
        count:       { $sum: 1 },
        totalAmount: { $sum: '$pricing.finalTotal' },
      },
    },
  ];

  const [stats, financials, cancelledRes] = await Promise.all([
    getOrderStats(),
    getFinancialStats(),
    CustomerOrder.aggregate(cancelledPipeline),
  ]);

  const cancelled = cancelledRes[0] || { count: 0, totalAmount: 0 };

  const result = {
    orderStats: stats,
    financials:  financials,
    cancelled: {
      count:       cancelled.count,
      totalAmount: cancelled.totalAmount,
    },
  };

  if (cacheKey) await statsCache.set(cacheKey, result);
  return result;
};

const VALID_CATEGORIES_ARRAY = [...VALID_CATEGORIES];

module.exports = {
  getOrderStats,
  getTodayOrderStats,
  getFinancialStats,
  getAnalyticsData,
  getInventoryCategories,
  getExpensesTotal,
  INVENTORY_CATEGORIES,
  VALID_CATEGORIES,
  VALID_CATEGORIES_ARRAY,
};
