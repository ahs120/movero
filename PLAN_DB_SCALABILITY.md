# 📋 خطة رفع Database Design Quality & Scalability & Maintainability

> **الهدف:** رفع الـ Score من 6/10 → 9/10 في القسمين  
> **تاريخ الإنشاء:** 2026-05-06  
> **الحالة:** Pending

---

## 📊 الجزء الأول: Database Design Quality (6/10 → 9/10)

### DB-01: حذف الـ Dead Models 🔴 Critical

**المشكلة:**
- `models/Order.js` و `models/Inventory.js` مش مستخدمين في أي مكان
- بيعملوا phantom collections في MongoDB لو أي كود استوردهم بالغلط
- بيلبسوا المطورين الجدد

**الإجراء:**
```bash
# Option A: Archive
mkdir -p scripts/legacy
git mv models/Order.js scripts/legacy/Order.legacy.js
git mv models/Inventory.js scripts/legacy/Inventory.legacy.js

# Option B: Delete
git rm models/Order.js models/Inventory.js
```

**التحقق:**
- `grep -r "models/Order'" .` و `grep -r "models/Inventory'" .` — لازم يرجع 0 نتائج
- التطبيق يشتغل بدون أي error

---

### DB-02: إضافة MongoDB Transactions لـ Order Creation 🔴 Critical

**المشكلة:**
- `services/customerOrderService.js:createCustomerOrder` بيستخدم manual rollback
- لو العملية وقعت بين stock decrement و order creation → المخزون بيضيع
- لو promo consumption وقع بعد stock decrement → نفس المشكلة

**الحل:**
```js
// services/customerOrderService.js

const createCustomerOrder = async (sessionData, idempotencyKey) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    // 1. Recalculate prices (read-only, no session needed)
    const pricingResult = await recalculatePricing(sessionData.items);

    // 2. Decrement stock atomically WITH session
    const decremented = [];
    for (const item of sessionData.items) {
      const success = await decrementStock(
        item.productId, item.selectedSize, item.quantity, session
      );
      if (!success) {
        await session.abortTransaction();
        session.endSession();
        throw new AppError(
          `الكمية غير متاحة لـ "${item.productName}" (${item.selectedSize}).`,
          409
        );
      }
      decremented.push(item);
    }

    // 3. Consume promo WITH session
    let promoDiscount = 0;
    if (sessionData.pricing?.promoCode) {
      const promo = await consumePromoCode(
        sessionData.pricing.promoCode,
        pricingResult.totalAfterDiscount,
        session
      );
      if (!promo) {
        await session.abortTransaction();
        session.endSession();
        throw new AppError('كود الخصم لم يعد صالحًا.', 400);
      }
      promoDiscount = calculatePromoDiscount(promo, pricingResult.totalAfterDiscount);
    }

    // 4. Create order WITH session
    const orderCode = await generateOrderCode(session);
    const trackingToken = uuidv4();
    const finalTotal = pricingResult.totalAfterDiscount - promoDiscount;

    let depositRequired = 0;
    if (sessionData.payment.method === 'cash_on_delivery') {
      depositRequired = Math.ceil(finalTotal * 0.5);
    }

    const [order] = await CustomerOrder.create([{
      orderCode, idempotencyKey, trackingToken,
      customer: sessionData.customer,
      address: sessionData.address,
      items: pricingResult.items,
      pricing: {
        totalBeforeDiscount: pricingResult.totalBeforeDiscount,
        totalAfterDiscount: pricingResult.totalAfterDiscount,
        promoCode: sessionData.pricing?.promoCode || null,
        promoDiscount,
        finalTotal,
      },
      payment: {
        method: sessionData.payment.method,
        depositRequired,
        paymentProofPath: sessionData.payment.paymentProofPath || null,
      },
      status: 'pending_review',
    }], { session });

    await session.commitTransaction();
    session.endSession();

    logger.info('Customer order created', { orderCode, trackingToken, total: finalTotal });
    await statsCache.invalidateDashboard();

    return order;

  } catch (err) {
    // Transaction auto-aborts on throw, but ensure cleanup
    try { await session.abortTransaction(); } catch {}
    session.endSession();
    throw err;
  }
};
```

**تعديلات مطلوبة في الدوال المساعدة:**
- `decrementStock(productId, size, quantity, session)` — تمرير `{ session }` لـ `findOneAndUpdate`
- `incrementStock(productId, size, quantity, session)` — نفس الشيء
- `consumePromoCode(code, orderTotal, session)` — تمرير `{ session }` لـ `findOneAndUpdate`
- `generateOrderCode(session)` — تمرير `{ session }` لـ `findOneAndUpdate`

> **ملاحظة:** MongoDB Atlas M0+ يدعم transactions على replica sets

**التحقق:**
- Unit test: order creation + stock decrement في transaction واحدة
- Unit test: transaction rollback لما stock مش كافي
- Integration test: crash recovery scenario

---

### DB-03: إضافة Compound Index لـ OrderSession 🟠 Medium

**المشكلة:**
- `middleware/publicCsrf.js:67` بيعمل query:
  ```js
  OrderSession.findOne({ sessionId, csrfToken, expiresAt: { $gt: new Date() } })
  ```
- بدون index → collection scan على كل public API call

**الحل:**
```js
// models/OrderSession.js — add after schema definition
orderSessionSchema.index({ sessionId: 1, csrfToken: 1 });
orderSessionSchema.index({ expiresAt: 1 }); // TTL already exists, but explicit for clarity
```

**التحقق:**
- `db.ordersessions.getIndexes()` — لازم يظهر الـ compound index
- Query explain: `db.ordersessions.find({sessionId: "x", csrfToken: "y"}).explain("executionStats")` — لازم يستخدم IXSCAN

---

### DB-04: تنظيف Legacy Fields في Expense 🟡 Low

**المشكلة:**
- `models/Expense.js:41-42` فيها `description` و `reason` legacy fields
- مش مستخدمين في أي controller أو service

**الحل:**
```js
// models/Expense.js — remove these lines:
// description: { type: String, trim: true },
// reason:      { type: String, trim: true },
```

**Migration script:**
```js
// scripts/cleanupExpenseFields.js
db.expenses.updateMany({}, { $unset: { description: "", reason: "" } });
```

---

### DB-05: إزالة Redundant Price Storage في OrderSession 🟡 Low

**المشكلة:**
- `models/OrderSession.js:66-67` بتخزن `priceBeforeDiscount` و `priceAfterDiscount` في items
- الأسعار دايماً بيتحسبوا server-side في `recalculatePricing`
- تخزينهم = بيانات قديمة ممكن تكون غلط

**الحل:**
```js
// models/OrderSession.js — simplify items sub-schema
items: [
  {
    productId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Product',
    },
    selectedSize:  { type: String },
    quantity:      { type: Number, min: 1 },
    // REMOVE: priceBeforeDiscount and priceAfterDiscount
  },
],
```

**تعديلات مطلوبة:**
- `services/orderSessionService.js` — شيل كتابة الـ price fields في `updateCart`
- `services/customerOrderService.js:recalculatePricing` — بيتحسب من DB أصلاً، مش محتاج تعديل

**Migration script:**
```js
db.ordersessions.updateMany({}, [
  { $set: { items: { $map: {
    input: "$items",
    as: "i",
    in: { productId: "$$i.productId", selectedSize: "$$i.selectedSize", quantity: "$$i.quantity" }
  }}}}
]);
```

---

### DB-06: تحسين Index لـ PromoCode Lookup 🟡 Low

**المشكلة:**
- `consumePromoCode` بيعمل `findOneAndUpdate` بـ conditions معقدة
- الـ index الحالي `{ code: 1, isActive: 1 }` مش كافي

**الحل:**
```js
// models/PromoCode.js — replace existing index
promoCodeSchema.index({ code: 1, isActive: 1, expiresAt: 1 });
```

---

## 📈 الجزء الثاني: Scalability & Maintainability (6/10 → 9/10)

### SM-01: توحيد VALID_CATEGORIES — Single Source of Truth 🔴 Critical

**المشكلة:**
الـ categories مكررة في 5+ ملفات:
- `services/dashboardService.js`
- `services/inventoryItemService.js`
- `services/inventoryService.js`
- `services/productService.js`
- `controllers/publicApiController.js:71`
- `middleware/validation.js:100`

**الحل:**

**Step 1:** تأكد إن `dashboardService.js` هو الـ source:
```js
// services/dashboardService.js
const VALID_CATEGORIES = new Set(['men', 'women', 'kids', 'perfumes', 'sports']);

const VALID_CATEGORIES_ARRAY = [...VALID_CATEGORIES]; // for Zod enum, etc.

module.exports = { VALID_CATEGORIES, VALID_CATEGORIES_ARRAY, ... };
```

**Step 2:** استبدل في كل ملف:
```js
// بدل:
const VALID_CATEGORIES = ['men', 'women', 'kids', 'perfumes', 'sports'];

// خلي:
const { VALID_CATEGORIES } = require('../services/dashboardService');
// أو للـ array:
const { VALID_CATEGORIES_ARRAY } = require('../services/dashboardService');
```

**الملفات المطلوب تعديلها:**
| الملف | التعديل |
|-------|---------|
| `services/inventoryItemService.js` | استبدال الـ local array |
| `services/inventoryService.js` | استبدال الـ local array |
| `services/productService.js` | استبدال الـ local array |
| `controllers/publicApiController.js` | حذف السطر 71، استيراد من dashboardService |
| `middleware/validation.js` | استبدال في `inventoryItemValidationRules` |
| `validators/schemas.js` | استخدام `VALID_CATEGORIES_ARRAY` في `z.enum()` |

---

### SM-02: إزالة Dual Validation System 🔴 Critical

**المشكلة:**
- Zod + express-validator شغالين بالتوازي
- 368 سطر dead code في `middleware/validation.js` و `middleware/customerValidation.js`
- `inventoryItemController.js` لسه بيستخدم `validationResult(req)`

**الخطة:**

#### Step 1: هاجر `inventoryItemController` لـ Zod

```js
// validators/schemas.js — already has inventoryItemSchema
// Add edit schema:
const inventoryItemEditSchema = z.object({
  name: z.string().trim().min(1, "اسم الصنف مطلوب").max(200),
  season: z.enum(["summer", "winter", "autumn", "spring"], {
    message: "الموسم غير صحيح",
  }),
});
```

```js
// controllers/inventoryItemController.js
// REMOVE: const { validationResult } = require("express-validator");
// REMOVE: كل الـ validationResult(req) blocks
// في postAddItem, postEditItem: Zod middleware بيتولى الـ validation
// في updateItemProducts: validate بـ Zod في الـ route
```

```js
// routes/inventory.js
// REPLACE:
inventoryItemValidationRules, editItemValidationRules
// WITH:
const validate = require('../validators/validate');
const { inventoryItemSchema, inventoryItemEditSchema } = require('../validators/schemas');
// و استخدم validate(inventoryItemSchema) في الـ route
```

#### Step 2: هاجر `productValidation.js` لـ Zod

```js
// routes/inventory.js
// REPLACE:
const { productValidationRules, validateProduct } = require('../middleware/productValidation');
// WITH:
const { productCreateSchema, productUpdateSchema } = require('../validators/schemas');
const validate = require('../validators/validate');
```

> **ملاحظة:** `validateProduct` middleware بيعمل DB lookup — ده لازم يتنقل لـ productService

#### Step 3: انقل `whitelistBody` لمكان مناسب

```js
// middleware/sanitize.js — new file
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

module.exports = { whitelistBody };
```

#### Step 4: احذف الـ dead files

```bash
rm middleware/validation.js
rm middleware/customerValidation.js
rm middleware/productValidation.js
npm uninstall express-validator
```

#### Step 5: حدّث `package.json`

```bash
npm uninstall express-validator
```

**التحقق:**
- كل الـ routes تشتغل بدون express-validator
- `grep -r "express-validator" .` — لازم يرجع 0 نتائج (عدا node_modules)
- كل الـ validation errors بترجع بنفس الـ format

---

### SM-03: استخراج Logic من publicApiController لـ Services 🟠 Medium

**المشكلة:**
- `controllers/publicApiController.js` (459 سطر) controller سمين
- بيستعلم من DB مباشرة (Product, CustomerOrder)
- بيحتوي business logic (stock filtering, Redis caching)

**الخطة:**

#### 3A: نقل `getProducts` لـ productService

```js
// services/productService.js — new function
const PUBLIC_PRODUCTS_LIMIT = 100;

const getPublicProducts = async (category) => {
  const cacheKey = category ? `products:${category}` : 'products:all';

  // Try Redis cache
  try {
    const redisCache = require('./redisCache');
    const cached = await redisCache.get(cacheKey);
    if (cached) return cached;
  } catch {}

  const query = {};
  const { VALID_CATEGORIES_ARRAY } = require('./dashboardService');
  if (category && VALID_CATEGORIES_ARRAY.includes(category)) {
    query.category = category;
  }

  const products = await Product.find(query)
    .select('name description category sizes price discount images')
    .limit(PUBLIC_PRODUCTS_LIMIT)
    .lean();

  const available = products
    .map((p) => ({ ...p, sizes: p.sizes.filter((s) => s.quantity > 0) }))
    .filter((p) => p.sizes.length > 0);

  const response = { success: true, products: available, total: available.length };

  try {
    const redisCache = require('./redisCache');
    await redisCache.set(cacheKey, response, 60);
  } catch {}

  return response;
};
```

```js
// controllers/publicApiController.js — thin controller
const getProducts = async (req, res, next) => {
  try {
    const response = await productService.getPublicProducts(req.query.category);
    res.json(response);
  } catch (err) {
    next(err);
  }
};
```

#### 3B: نقل `getWaybill` لـ orderService

```js
// services/orderService.js — new function
const getWaybillPath = async (token) => {
  if (!token || typeof token !== 'string') {
    throw new AppError('Token required.', 400);
  }

  const order = await CustomerOrder.findOne({ trackingToken: token })
    .select('shipping.waybillPath')
    .lean();

  if (!order?.shipping?.waybillPath) {
    throw new AppError('غير موجود.', 404);
  }

  const allowedDir = path.resolve(path.join(__dirname, '..', 'uploads', 'waybills'));
  return assertSafePath(order.shipping.waybillPath, allowedDir);
};
```

```js
// controllers/publicApiController.js — thin controller
const getWaybill = async (req, res, next) => {
  try {
    const safePath = await orderService.getWaybillPath(req.params.token);
    res.sendFile(safePath, (err) => {
      if (err && !res.headersSent) {
        res.status(err.status || 404).json({ success: false, message: 'ملف غير موجود.' });
      }
    });
  } catch (err) {
    if (err.isOperational) {
      return res.status(err.statusCode).json({ success: false, message: err.message });
    }
    next(err);
  }
};
```

#### 3C: إزالة Direct Model Imports من Controller

```js
// controllers/publicApiController.js — REMOVE:
// const Product = require('../models/Product');
// const CustomerOrder = require('../models/CustomerOrder');
```

---

### SM-04: إضافة Repository/DAO Layer 🟠 Medium

**المشكلة:**
- الـ services بتستخدم Mongoose models مباشرة
- لو حبيت تبدّل DB (أو حتى تغيّر طريقة الاستعلام)، لازم تعدّل كل service

**الحل:**
إنشاء `repositories/` layer بيغلف كل الـ DB operations:

```
repositories/
  orderRepo.js        → CustomerOrder.find, findById, create, updateOne
  productRepo.js      → Product.find, findById, findOneAndUpdate
  inventoryItemRepo.js → InventoryItem.find, findById, aggregate
  expenseRepo.js      → Expense.find, create, aggregate
  promoRepo.js        → PromoCode.find, findOneAndUpdate
  sessionRepo.js      → OrderSession.find, findOne, create, deleteOne
  adminRepo.js        → Admin.findOne, findByIdAndUpdate
  counterRepo.js      → Counter.findOneAndUpdate
```

**مثال:**
```js
// repositories/orderRepo.js
const CustomerOrder = require('../models/CustomerOrder');

const findById = (id, select) => CustomerOrder.findById(id, select).lean();
const findByTrackingToken = (token) =>
  CustomerOrder.findOne({ trackingToken: token })
    .select('orderCode status items pricing shipping createdAt trackingToken')
    .populate('items.productId', 'name images')
    .lean();

const findByFilters = (query, select, sort, skip, limit) =>
  CustomerOrder.find(query).select(select).sort(sort).skip(skip).limit(limit).lean();

const count = (query) => CustomerOrder.countDocuments(query);

const create = (data, session) =>
  session ? CustomerOrder.create([data], { session }) : CustomerOrder.create(data);

const updateStatus = (id, status) =>
  CustomerOrder.findByIdAndUpdate(id, { status }, { new: true }).lean();

module.exports = { findById, findByTrackingToken, findByFilters, count, create, updateStatus };
```

> **ملاحظة:** ده مش ضروري للمشروع الحالي — لو المشروع مش هيتبدّل DB، ممكن يتأجل. لكن لو في خطة للـ scaling، ده important.

---

### SM-05: إضافة Dockerfile + docker-compose 🟡 Low

**المشكلة:**
- Deployment PM2-only — لا Docker support
- مش بيشتغل على أي بيئة بشكل متساوي

**الحل:**

```dockerfile
# Dockerfile
FROM node:22-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --only=production

COPY . .

# Create upload directories
RUN mkdir -p uploads/payment-proofs uploads/waybills public/uploads/items public/uploads/products

EXPOSE 5000

CMD ["node", "server.js"]
```

```yaml
# docker-compose.yml
version: '3.8'
services:
  app:
    build: .
    ports:
      - "5000:5000"
    env_file:
      - .env
    depends_on:
      - redis
    restart: unless-stopped

  redis:
    image: redis:7-alpine
    ports:
      - "6379:6379"
    restart: unless-stopped
```

---

### SM-06: إضافة GitHub Actions CI 🟡 Low

**المشكلة:**
- لا CI/CD — مش بيشتغل lint أو tests تلقائياً

**الحل:**

```yaml
# .github/workflows/ci.yml
name: CI
on:
  push:
    branches: [main, develop]
  pull_request:
    branches: [main]

jobs:
  lint-and-test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
      - run: npm ci
      - run: npm run lint
      - run: npm test
```

---

### SM-07: إضافة LRU Eviction لـ statsCache 🟡 Low

**المشكلة:**
- `services/statsCache.js:16` — `_store` هو plain Map بدون max-size
- تحت memory pressure، بيكبر من غير limit

**الحل:**
```bash
npm install lru-cache
```

```js
// services/statsCache.js
const { LRUCache } = require('lru-cache');

const _store = new LRUCache({
  max: 100,          // max 100 entries
  maxSize: 5 * 1024 * 1024,  // 5MB total
  sizeCalculation: (entry) => JSON.stringify(entry).length,
  ttl: 5 * 60 * 1000,  // 5 min default TTL
  allowStale: false,
});

// Replace _store.get(key) → _store.get(key)?.value
// Replace _store.set(key, { value, ts }) → _store.set(key, { value, ts })
// Replace _store.delete(key) → _store.delete(key)
```

---

## 🗓️ ترتيب التنفيذ

| المرحلة | المهام | الأولوية | المدة التقديرية |
|---------|--------|----------|----------------|
| **Phase 1** | DB-01, DB-03, SM-01 | 🔴 Critical | 1 يوم |
| **Phase 2** | SM-02, SM-03 | 🔴 Critical | 2-3 أيام |
| **Phase 3** | DB-02, DB-04, DB-05, DB-06 | 🟠 Medium | 2-3 أيام |
| **Phase 4** | SM-04, SM-05, SM-06, SM-07 | 🟡 Low | 2-3 أيام |

**الإجمالي التقديري:** 7-10 أيام عمل

---

## ✅ قائمة التحقق النهائية

- [ ] DB-01: Dead models محذوفة
- [ ] DB-02: MongoDB transactions في createCustomerOrder
- [ ] DB-03: OrderSession compound index
- [ ] DB-04: Expense legacy fields محذوفة
- [ ] DB-05: OrderSession items prices محذوفة
- [ ] DB-06: PromoCode index محسّن
- [ ] SM-01: VALID_CATEGORIES موحّد في dashboardService
- [ ] SM-02: express-validator محذوف بالكامل، Zod فقط
- [ ] SM-03: publicApiController رفيع، logic في services
- [ ] SM-04: Repository layer (اختياري)
- [ ] SM-05: Dockerfile + docker-compose
- [ ] SM-06: GitHub Actions CI
- [ ] SM-07: LRU eviction في statsCache
