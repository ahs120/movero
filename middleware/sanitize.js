const sanitizeParam = (paramName) => (req, res, next) => {
  if (req.params && typeof req.params[paramName] === 'string') {
    // Allow only: letters (a-z A-Z), Arabic (U+0600–U+06FF), digits, hyphens, underscores
    req.params[paramName] = req.params[paramName].replace(/[^a-zA-Z0-9\u0600-\u06FF\-_]/g, '');
  }
  next();
};

const whitelistBody = (allowedFields) => (req, res, next) => {
  if (!req.body || typeof req.body !== 'object') {
    req.body = {};
    return next();
  }
  const sanitized = {};
  for (const key of allowedFields) {
    if (req.body[key] !== undefined) {
      sanitized[key] = req.body[key];
    }
  }
  req.body = sanitized;
  next();
};

module.exports = { sanitizeParam, whitelistBody };
