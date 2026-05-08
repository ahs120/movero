'use strict';

/**
 * Run this once after deployment:
 *   node scripts/ensureIndexes.js
 *
 * MongoDB createIndex() is idempotent — safe to call repeatedly.
 */

const mongoose = require('mongoose');
require('dotenv').config();

const ensureIndexes = async () => {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    console.error('MONGODB_URI not set');
    process.exit(1);
  }

  await mongoose.connect(uri, {
    serverSelectionTimeoutMS: 10_000,
    connectTimeoutMS: 10_000,
  });

  const db = mongoose.connection.db;

  // CustomerOrder — text search index (replaces $regex full scan)
  // default_language: 'none' disables stop-word filtering — works for Arabic text
  await db.collection('customerorders').createIndex(
    {
      orderCode: 'text',
      'customer.fullName': 'text',
      'customer.primaryPhone': 'text',
    },
    { name: 'order_text_search', default_language: 'none' },
  );

  // CustomerOrder — common filter combos (status + date range)
  await db.collection('customerorders').createIndex(
    { status: 1, createdAt: -1 },
    { name: 'order_status_date' },
  );

  // Product — public listing (category + in-stock filter)
  await db.collection('products').createIndex(
    { category: 1, 'sizes.quantity': 1 },
    { name: 'product_category_stock' },
  );

  // OrderSession — TTL index (expireAfterSeconds: 0 relies on the expiresAt field value)
  await db.collection('ordersessions').createIndex(
    { expiresAt: 1 },
    { expireAfterSeconds: 0, name: 'session_ttl' },
  );

  console.warn('✅ Indexes ensured');
  await mongoose.disconnect();
};

ensureIndexes().catch((err) => {
  console.error(err);
  process.exit(1);
});
