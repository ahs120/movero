"use strict";

const dashboardService = require("../services/dashboardService");

/**
 * @desc  Render the main dashboard page
 *        (Orders section + Inventory categories + Sales summary)
 * @route GET /dashboard
 * @access Private
 */
const getDashboard = async (req, res, next) => {
  try {
    const [orderStats, financials, todayStats] = await Promise.all([
      dashboardService.getOrderStats(),
      dashboardService.getFinancialStats(),
      dashboardService.getTodayOrderStats(),
    ]);

    const categories = dashboardService.getInventoryCategories();

    return res.render("dashboard/index", {
      title: "Vero Admin — لوحة التحكم",
      description: "لوحة تحكم Vero الرئيسية",
      admin: req.admin,
      orderStats,
      todayStats,
      categories,
      sales: financials.revenueByStatus,
      salesTotal: financials.revenue,
      expenses: financials.expenses,
      profit: financials.profit,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getDashboard,
};
