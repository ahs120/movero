/**
 * DB-05: Remove redundant price fields from OrderSession items.
 * 
 * Removes `priceBeforeDiscount` and `priceAfterDiscount` from
 * OrderSession items sub-documents. These prices are always
 * recalculated server-side and storing them creates stale data risk.
 * 
 * Usage: node scripts/cleanupOrderSessionPrices.js
 * 
 * Run this ONCE after deploying the schema change.
 * NOTE: Only affects temporary session documents (TTL 2 hours),
 * so this is mainly for documentation/completeness.
 */

'use strict';

const mongoose = require('mongoose');
require('dotenv').config();

const MONGO_URI = process.env.MONGO_URI;

async function migrate() {
  console.log('Connecting to MongoDB...');
  await mongoose.connect(MONGO_URI);
  console.log('Connected.');

  const db = mongoose.connection.db;
  const result = await db.collection('ordersessions').updateMany(
    {},
    [{
      $set: {
        items: {
          $map: {
            input: '$items',
            as: 'i',
            in: {
              productId:    '$$i.productId',
              productName:  '$$i.productName',
              selectedSize: '$$i.selectedSize',
              quantity:     '$$i.quantity',
            },
          },
        },
      },
    }],
  );

  console.log(`Matched: ${result.matchedCount}, Modified: ${result.modifiedCount}`);
  console.log('Done — priceBeforeDiscount and priceAfterDiscount removed from OrderSession items.');

  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
