/**
 * DB-04: Clean up legacy fields from Expense documents.
 * 
 * Removes `description` and `reason` fields that are no longer
 * part of the Expense schema.
 * 
 * Usage: node scripts/cleanupExpenseFields.js
 * 
 * Run this ONCE after deploying the schema change.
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
  const result = await db.collection('expenses').updateMany(
    {},
    { $unset: { description: '', reason: '' } },
  );

  console.log(`Matched: ${result.matchedCount}, Modified: ${result.modifiedCount}`);
  console.log('Done — legacy fields (description, reason) removed from all expense documents.');

  await mongoose.disconnect();
}

migrate().catch((err) => {
  console.error('Migration failed:', err);
  process.exit(1);
});
