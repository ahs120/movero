"use strict";

const { ZodError } = require("zod");

/**
 * Validate request against a Zod schema.
 * Supports validating body, query, and params.
 *
 * @param {import('zod').ZodSchema} schema - Zod schema to validate against
 * @param {'body'|'query'|'params'} [source='body'] - Which request property to validate
 * @returns {import('express').RequestHandler}
 */
const validate = (schema, source = "body") => {
  return (req, res, next) => {
    try {
      const result = schema.parse(req[source]);
      req[source] = result; // replace with parsed/coerced data
      next();
    } catch (err) {
      if (err instanceof ZodError) {
        const firstError = err.errors[0];
        const message = firstError.message || "Invalid input";

        // For API routes → JSON, for page routes → re-render form
        if (
          req.headers["content-type"] === "application/json" ||
          req.path.startsWith("/api/")
        ) {
          return res.status(400).json({ success: false, message });
        }
        req.flashError = message;
        return res.redirect("back");
      }
      next(err);
    }
  };
};

module.exports = validate;
