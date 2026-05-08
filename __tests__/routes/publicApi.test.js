'use strict';

const request = require('supertest');
const app = require('../../server');
const Product = require('../../models/Product');

describe('GET /api/public/products', () => {
  beforeEach(async () => {
    await Product.create({
      name: 'Test Product',
      description: 'desc',
      category: 'men',
      sizes: [{ size: 'M', quantity: 5 }],
      price: 150,
      images: [],
    });
  });

  it('returns only in-stock products', async () => {
    const res = await request(app).get('/api/public/products');
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.products.length).toBeGreaterThan(0);
    res.body.products.forEach((p) => {
      expect(p.sizes.every((s) => s.quantity > 0)).toBe(true);
    });
  });

  it('filters by category', async () => {
    await Product.create({
      name: 'Women Dress',
      description: 'desc',
      category: 'women',
      sizes: [{ size: 'S', quantity: 3 }],
      price: 200,
      images: [],
    });

    const res = await request(app).get('/api/public/products?category=women');
    expect(res.status).toBe(200);
    res.body.products.forEach((p) => {
      expect(p.category).toBe('women');
    });
  });
});
