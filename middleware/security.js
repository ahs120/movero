'use strict';

const crypto = require('crypto');
const helmet = require('helmet');
const cors = require('cors');
const mongoSanitize = require('express-mongo-sanitize');
const rateLimit = require('express-rate-limit');
const compression = require('compression');

// ── Constants ──────────────────────────────────────────
const FIFTEEN_MINUTES = 15 * 60 * 1000;
const MAX_LOGIN_ATTEMPTS = 10;

// ── CSP nonce ──────────────────────────────────────────
const attachNonce = (req, res, next) => {
  res.locals.nonce = crypto.randomBytes(16).toString('base64');
  next();
};

// ── Helmet (security headers) ─────────────────────────
const helmetMiddleware = helmet({
  hsts: { maxAge: 31_536_000, includeSubDomains: true, preload: true },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com', 'https://unpkg.com'],
      fontSrc: ["'self'", 'https://fonts.gstatic.com'],
      scriptSrc: ["'self'", 'https://unpkg.com', (_req, res) => `'nonce-${res.locals.nonce}'`],
      scriptSrcAttr: ["'none'"], // no inline event handlers — use addEventListener instead
      imgSrc: ["'self'", 'data:', 'https://*.tile.openstreetmap.org'],
      connectSrc: ["'self'", 'https://nominatim.openstreetmap.org'],
      objectSrc: ["'none'"],       // block <object>, <embed>, <applet>
      baseUri: ["'self'"],         // prevent <base> hijacking
      formAction: ["'self'"],      // prevent form submission to external URLs
      frameAncestors: ["'none'"],  // prevent embedding in iframes
      ...(process.env.CSP_REPORT_URI ? { reportUri: process.env.CSP_REPORT_URI } : {}),
    },
  },
  referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
});

// ── CORS ───────────────────────────────────────────────
const corsMiddleware = cors({
  origin: process.env.CLIENT_URL || 'http://localhost:5000',
  credentials: true,
});

// ── Login rate limiter ─────────────────────────────────
const loginLimiter = rateLimit({
  windowMs: FIFTEEN_MINUTES,
  max: MAX_LOGIN_ATTEMPTS,
  handler: (_req, res) => {
    res.status(429).render('auth/login', {
      title: 'Vero Admin — Login',
      error: 'Too many login attempts. Please try again after 15 minutes.',
      csrfToken: res.locals.csrfToken,
    });
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// ── HTTPS redirect (production only) ──────────────────
const httpsRedirect = (req, res, next) => {
  if (req.headers['x-forwarded-proto'] !== 'https') {
    return res.redirect(301, `https://${req.headers.host}${req.url}`);
  }
  next();
};

// ── Compression ────────────────────────────────────────
const compressionMiddleware = compression({
  level: 6,        // balanced CPU vs ratio
  threshold: 1024, // skip tiny responses < 1KB
});

module.exports = {
  attachNonce,
  helmetMiddleware,
  corsMiddleware,
  loginLimiter,
  httpsRedirect,
  mongoSanitize: mongoSanitize(),
  compression: compressionMiddleware,
};
