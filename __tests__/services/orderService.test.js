'use strict';

const { updateOrderStatus, VALID_STATUSES, STATUS_TRANSITIONS } = require('../../services/orderService');
const CustomerOrder = require('../../models/CustomerOrder');
const Counter = require('../../models/Counter');

const makeOrder = async (status = 'pending_review') => {
  const counter = await Counter.findOneAndUpdate(
    { date: 'test' }, { $inc: { seq: 1 } }, { new: true, upsert: true },
  );
  return CustomerOrder.create({
    orderCode: `TEST-${counter.seq}`,
    trackingToken: `tok-${counter.seq}`,
    customer: { fullName: 'Test User', primaryPhone: '01099999999' },
    address: {
      governorate: 'القاهرة', area: 'مصر الجديدة', detailedAddress: 'شارع 9',
      buildingName: 'بناية 1', floorNumber: '1', apartmentNumber: '1',
    },
    items: [],
    pricing: { totalBeforeDiscount: 0, totalAfterDiscount: 0, finalTotal: 0 },
    payment: { method: 'cash_on_delivery' },
    status,
  });
};

describe('STATUS_TRANSITIONS', () => {
  it('covers all valid statuses', () => {
    VALID_STATUSES.forEach((s) => {
      expect(STATUS_TRANSITIONS).toHaveProperty(s);
    });
  });
});

describe('updateOrderStatus', () => {
  const regularAdmin = { role: 'admin', username: 'admin1' };
  const superAdmin   = { role: 'superadmin', username: 'super1' };

  it('allows valid transition for regular admin', async () => {
    const order = await makeOrder('pending_review');
    const updated = await updateOrderStatus(order._id.toString(), 'pending_preparation', regularAdmin);
    expect(updated.status).toBe('pending_preparation');
  });

  it('rejects invalid transition for regular admin', async () => {
    const order = await makeOrder('pending_review');
    await expect(
      updateOrderStatus(order._id.toString(), 'completed', regularAdmin),
    ).rejects.toMatchObject({ statusCode: 403 });
  });

  it('allows any transition for superadmin', async () => {
    const order = await makeOrder('pending_review');
    const updated = await updateOrderStatus(order._id.toString(), 'completed', superAdmin);
    expect(updated.status).toBe('completed');
  });

  it('throws 404 for non-existent order', async () => {
    const fakeId = '000000000000000000000000';
    await expect(
      updateOrderStatus(fakeId, 'pending_preparation', regularAdmin),
    ).rejects.toMatchObject({ statusCode: 404 });
  });
});
