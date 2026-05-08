'use strict';

const { doubleCsrf } = require('csrf-csrf');

const isProduction = process.env.NODE_ENV === 'production';

// ── PUBLIC routes that skip admin CSRF ─────────────────
// NOTE: '/order' (with trailing slash) vs '/orders' (admin) distinction
// is intentional — see original server.js comment for reasoning.
//   '/order'          → customer landing  → SKIP csurf  ✓
//   '/order/info'     → customer info     → SKIP csurf  ✓
//   '/orders'         → admin orders page → APPLY csurf ✓
//   '/orders/:id/...' → admin order AJAX  → APPLY csurf ✓
const isPublicPath = (path) =>
  path.startsWith('/api/public') ||
  path === '/order' ||
  path.startsWith('/order/') ||
  path === '/dash-bord/login';

// ── Double-submit CSRF ─────────────────────────────────
const { generateCsrfToken, doubleCsrfProtection } = doubleCsrf({
  getSecret: () => process.env.CSRF_SECRET || process.env.SESSION_SECRET,
  getSessionIdentifier: (req) =>
    req.cookies?.token ||
    req.session?.id ||
    req.cookies?.[isProduction ? '__Host-vero.sid' : 'vero.sid'] ||
    'anonymous',
  cookieName: isProduction ? '__Host-psifi.x-csrf-token' : 'psifi.x-csrf-token',
  cookieOptions: { sameSite: 'lax', path: '/', secure: isProduction },
  size: 64,
  getCsrfTokenFromRequest: (req) =>
    req.headers['x-csrf-token'] || req.body?._csrf || req.query?._csrf,
});

// ── Conditional middleware: admin only ─────────────────
const conditionalCsrf = (req, res, next) => {
  if (isPublicPath(req.path)) return next();
  doubleCsrfProtection(req, res, next);
};

// ── Inject token into res.locals for views ─────────────
const attachCsrfToken = (req, res, next) => {
  if (!isPublicPath(req.path)) {
    res.locals.csrfToken = generateCsrfToken(req, res);
  }
  next();
};

// ── CSRF error handler (must come before global errorHandler) ──
const csrfErrorHandler = (err, req, res, next) => {
  if (err.code !== 'EBADCSRFTOKEN' && err.code !== 'forbidden') return next(err);

  if (req.path.startsWith('/api/')) {
    return res.status(403).json({ success: false, message: 'Invalid CSRF Token' });
  }
  res.status(403).send('Invalid CSRF Token');
};

module.exports = { conditionalCsrf, attachCsrfToken, csrfErrorHandler };
