'use strict';

const path = require('path');
const { assertSafePath } = require('../../utils/pathUtils');

describe('assertSafePath', () => {
  const allowedDir = '/uploads/payment-proofs';

  it('returns resolved path for safe file', () => {
    const result = assertSafePath('/uploads/payment-proofs/proof.jpg', allowedDir);
    expect(result).toBe(path.resolve('/uploads/payment-proofs/proof.jpg'));
  });

  it('throws 403 for path traversal attempt', () => {
    expect(() =>
      assertSafePath('/uploads/payment-proofs/../../etc/passwd', allowedDir),
    ).toThrow(expect.objectContaining({ statusCode: 403, code: 'PATH_TRAVERSAL' }));
  });

  it('throws 403 for absolute path outside allowed dir', () => {
    expect(() =>
      assertSafePath('/etc/passwd', allowedDir),
    ).toThrow(expect.objectContaining({ statusCode: 403 }));
  });
});
