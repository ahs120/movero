"use strict";

const winston = require("winston");

const transports = [
  new winston.transports.Console({
    format: winston.format.combine(
      winston.format.colorize(),
      winston.format.printf(({ timestamp, level, message, ...meta }) => {
        const metaStr =
          Object.keys(meta).length > 1 ? `  ${JSON.stringify(meta)}` : "";
        return `${timestamp} ${level}: ${message}${metaStr}`;
      }),
    ),
  }),
];

// Production: add daily rotate file transports
if (process.env.NODE_ENV === "production") {
  const DailyRotateFile = require("winston-daily-rotate-file");

  transports.push(
    new DailyRotateFile({
      dirname: "./logs",
      filename: "vero-%DATE%.log",
      datePattern: "YYYY-MM-DD",
      maxSize: "20m",
      maxFiles: "14d",
      level: "info",
    }),
    new DailyRotateFile({
      dirname: "./logs",
      filename: "vero-error-%DATE%.log",
      datePattern: "YYYY-MM-DD",
      maxSize: "20m",
      maxFiles: "30d",
      level: "error",
    }),
  );
}

/**
 * Console-only logger — no file output.
 */
const logger = winston.createLogger({
  level: process.env.LOG_LEVEL || "info",
  format: winston.format.combine(
    winston.format.timestamp({ format: "YYYY-MM-DD HH:mm:ss" }),
    winston.format.errors({ stack: true }),
    winston.format.json(),
  ),
  defaultMeta: { service: "vero-order-system" },
  transports,
});

module.exports = logger;
