'use strict';

const { createCustomerOrder, decrementStock } = require('../../services/customerOrderService');
const Product = require('../../models/Product');
const CustomerOrder = require('../../models/CustomerOrder');

const makeProduct = (overrides = {}) => ({
  name: 'Test Shirt',
  description: 'A test product',
  category: 'men',
  sizes: [{ size: 'M', quantity: 10 }],
  price: 200,
  discount: 0,
  costPrice: 100,
  images: [],
  ...overrides,
});

const makeSession = (productId) => ({
  customer: { fullName: 'Ahmed', primaryPhone: '01012345678' },
  address: {
    governorate: 'القاهرة',
    area: 'مدينة نصر',
    detailedAddress: 'شارع 1',
    buildingName: 'بناية 5',
    floorNumber: '3',
    apartmentNumber: '10',
  },
  items: [{ productId: productId.toString(), selectedSize: 'M', quantity: 2, productName: 'Test Shirt' }],
  pricing: null,
  payment: { method: 'cash_on_delivery' },
});

describe('decrementStock', () => {
  it('decrements when stock is sufficient', async () => {
    const product = await Product.create(makeProduct());
    const success = await decrementStock(product._id, 'M', 3);
    expect(success).toBe(true);
    const updated = await Product.findById(product._id).lean();
    expect(updated.sizes[0].quantity).toBe(7);
  });

  it('returns false when stock is insufficient', async () => {
    const product = await Product.create(makeProduct({ sizes: [{ size: 'M', quantity: 2 }] }));
    const success = await decrementStock(product._id, 'M', 5);
    expect(success).toBe(false);
    const updated = await Product.findById(product._id).lean();
    expect(updated.sizes[0].quantity).toBe(2); // unchanged
  });

  it('is atomic — concurrent decrements cannot overdraw', async () => {
    const product = await Product.create(makeProduct({ sizes: [{ size: 'M', quantity: 1 }] }));
    const [r1, r2] = await Promise.all([
      decrementStock(product._id, 'M', 1),
      decrementStock(product._id, 'M', 1),
    ]);
    // Exactly one should succeed
    expect([r1, r2].filter(Boolean).length).toBe(1);
    const updated = await Product.findById(product._id).lean();
    expect(updated.sizes[0].quantity).toBe(0);
  });
});

describe('createCustomerOrder', () => {
  it('creates order and decrements stock', async () => {
    const product = await Product.create(makeProduct());
    const order = await createCustomerOrder(makeSession(product._id), 'idempotency-key-1');

    expect(order.orderCode).toBeTruthy();
    expect(order.status).toBe('pending_review');
    expect(order.pricing.finalTotal).toBe(400); // 200 × 2

    const updated = await Product.findById(product._id).lean();
    expect(updated.sizes[0].quantity).toBe(8); // 10 - 2
  });

  it('rolls back stock if a later item is out of stock', async () => {
    const p1 = await Product.create(makeProduct({ name: 'Shirt 1' }));
    const p2 = await Product.create(
      makeProduct({ name: 'Shirt 2', sizes: [{ size: 'M', quantity: 1 }] }),
    );

    const session = {
      ...makeSession(p1._id),
      items: [
        { productId: p1._id.toString(), selectedSize: 'M', quantity: 2, productName: 'Shirt 1' },
        { productId: p2._id.toString(), selectedSize: 'M', quantity: 2, productName: 'Shirt 2' },
      ],
    };

    await expect(createCustomerOrder(session, 'idempotency-key-2')).rejects.toMatchObject({
      statusCode: 409,
    });

    const updated = await Product.findById(p1._id).lean();
    expect(updated.sizes[0].quantity).toBe(10); // rolled back
  });

  it('prevents duplicate submission via idempotency key', async () => {
    const product = await Product.create(makeProduct({ sizes: [{ size: 'M', quantity: 20 }] }));
    const session = makeSession(product._id);

    await createCustomerOrder(session, 'same-key');

    jest.spyOn(CustomerOrder, 'create').mockImplementationOnce(async () => {
      const err = new Error('E11000 duplicate key error collection: test.customerorders index: idempotencyKey_1 dup key');
      err.code = 11000;
      throw err;
    });

    await expect(createCustomerOrder(session, 'same-key')).rejects.toBeTruthy();
    
    CustomerOrder.create.mockRestore();
  });
});
