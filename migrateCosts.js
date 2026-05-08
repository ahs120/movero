/**
 * MIGRATION SCRIPT: Populate costPrice for existing CustomerOrders
 * 
 * This script will:
 * 1. Find all CustomerOrders where at least one item lacks a costPrice.
 * 2. Fetch the current costPrice from the Product model.
 * 3. Update the CustomerOrder items with this costPrice.
 * 
 * WARNING: This is an estimation. If product costs have changed since
 * the order was placed, the historical profit for these orders will
 * be slightly inaccurate.
 */

const mongoose = require('mongoose');
const CustomerOrder = require('./models/CustomerOrder');
const Product = require('./models/Product');
require('dotenv').config();

async function migrate() {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    console.log('Connected to MongoDB');

    const orders = await CustomerOrder.find({
      'items.costPrice': { $exists: false }
    });

    console.log(`Found ${orders.length} orders to migrate.`);

    for (const order of orders) {
      let updated = false;
      for (const item of order.items) {
        if (item.costPrice === undefined || item.costPrice === 0) {
          const product = await Product.findById(item.productId).select('costPrice');
          if (product) {
            item.costPrice = product.costPrice || 0;
            updated = true;
          }
        }
      }

      if (updated) {
        await order.save();
        console.log(`Updated order: ${order.orderCode}`);
      }
    }

    console.log('Migration complete.');
    process.exit(0);
  } catch (err) {
    console.error('Migration failed:', err);
    process.exit(1);
  }
}

migrate();
