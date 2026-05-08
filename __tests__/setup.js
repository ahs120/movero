const { MongoMemoryServer } = require('mongodb-memory-server');
const mongoose = require('mongoose');

// Prevent index creation to avoid mongod crash in restricted environments
mongoose.set('autoIndex', false);

let mongod;

jest.setTimeout(30000);

const path = require('path');
const fs = require('fs');

// Set TMPDIR to the workspace (E: drive) to avoid C: drive out-of-space issues
const customTmp = path.join(__dirname, '..', '.tmp');
if (!fs.existsSync(customTmp)) fs.mkdirSync(customTmp, { recursive: true });
process.env.TMPDIR = customTmp;

beforeAll(async () => {
  mongoose.set('autoIndex', false); // Prevent index creation
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

afterEach(async () => {
  const collections = mongoose.connection.collections;
  for (const key in collections) {
    await collections[key].deleteMany({});
  }
});

afterAll(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});
