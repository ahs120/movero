const express = require("express");
const router = express.Router();

const { login, logout } = require("../controllers/adminAuthController");
const { loginSchema } = require("../validators/schemas");
const validate = require("../validators/validate");
const { verifyToken, redirectIfLoggedIn } = require("../middleware/auth");

// ============================================
// Page Routes
// ============================================

/**
 * @route   GET /
 * @desc    Render login page (redirects to dashboard if already logged in)
 */
router.get("/dash-bord", redirectIfLoggedIn, (req, res) => {
  res.render("auth/login", {
    title: "Vero Admin — Login",
    error: null,
    csrfToken: res.locals.csrfToken,
  });
});

/**
 * @route   POST /admin/login
 * @desc    Process login form (validate, authenticate, set cookie, redirect)
 */
router.post("/dash-bord/login", validate(loginSchema), login);

/**
 * @route   POST /admin/logout
 * @desc    Clear auth cookie and redirect to login
 */
router.post("/admin/logout", verifyToken, logout);

module.exports = router;
