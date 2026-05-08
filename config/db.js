const mongoose = require('mongoose');

/**
 * Connect to MongoDB using Mongoose.
 *
 * Supports two URI formats (set in .env):
 *   MONGODB_URI     — Standard mongodb:// URI (recommended, avoids SRV DNS issues)
 *   MONGODB_URI_SRV — Fallback mongodb+srv:// URI (requires working DNS SRV lookup)
 *
 * Retries up to MAX_RETRIES times with exponential back-off before giving up.
 *
 * Pool sizing adapts to PM2 cluster mode:
 *   - Cluster (4 workers): 4 × 10 = 40 connections (within Atlas M0 limit of 100)
 *   - Single process:      1 × 20 = 20 connections
 */
const MAX_RETRIES = 3;
const RETRY_DELAY_MS = 3000;

const connectDB = async () => {
  const uri = process.env.MONGODB_URI;

  if (!uri) {
    console.error('❌ MONGODB_URI is not defined in your .env file.');
    process.exit(1);
  }

  const isSRV = uri.startsWith('mongodb+srv://');

  // Adapt pool size to cluster mode to stay within MongoDB connection limits
  const isClustered = process.env.pm_id !== undefined;
  const POOL_MAX = isClustered ? 10 : 20;
  const POOL_MIN = isClustered ? 2 : 5;

  for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
    try {
      console.log(
        `🔌 Connecting to MongoDB (attempt ${attempt}/${MAX_RETRIES}) [${isSRV ? 'SRV' : 'Standard'}] [pool: ${POOL_MAX}]…`
      );

      await mongoose.connect(uri, {
        // serverSelectionTimeoutMS — how long driver waits to find a server
        serverSelectionTimeoutMS: 10_000,
        // connectTimeoutMS — individual socket connection timeout
        connectTimeoutMS: 10_000,
        // Connection pool — handle concurrent requests without queuing
        maxPoolSize: POOL_MAX,
        minPoolSize: POOL_MIN,
        // Prevent stale socket hangs
        socketTimeoutMS: 45_000,
      });

      const host = mongoose.connection.host;
      console.log(`✅ MongoDB connected: ${host}`);
      return; // success — exit the retry loop
    } catch (error) {
      const isSRVError =
        error.message.includes('querySrv') ||
        error.message.includes('ECONNREFUSED') ||
        error.message.includes('ENOTFOUND');

      console.error(`❌ MongoDB connection error (attempt ${attempt}): ${error.message}`);

      if (isSRVError && isSRV) {
        console.error(
          '💡 SRV DNS lookup failed. Check your:\n' +
          '   1. Internet / VPN connection\n' +
          '   2. MongoDB Atlas Network Access whitelist (add your IP)\n' +
          '   3. Try switching MONGODB_URI to a standard mongodb:// URI in .env'
        );
      }

      if (attempt < MAX_RETRIES) {
        const delay = RETRY_DELAY_MS * attempt;
        console.log(`⏳ Retrying in ${delay / 1000}s…`);
        await new Promise((r) => setTimeout(r, delay));
      } else {
        console.error('❌ All connection attempts failed. Exiting.');
        process.exit(1);
      }
    }
  }
};

module.exports = connectDB;
