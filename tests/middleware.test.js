const test = require('node:test');
const assert = require('node:assert/strict');

const { createAuthenticateToken, requireRole } = require('../src/interfaces/http/middleware/authMiddleware');
const notFoundHandler = require('../src/interfaces/http/middleware/notFoundHandler');
const errorHandler = require('../src/interfaces/http/middleware/errorHandler');
const AppError = require('../src/domain/errors/AppError');

test('Auth & RBAC Middleware: memvalidasi header Bearer JWT dan pembatasan role (SRS 4.4 & 5.3)', () => {
  const tokenService = {
    verify(token) {
      if (token === 'valid-token') return { id_user: '1', role: 'ADMIN' };
      throw new Error('invalid');
    },
  };
  const authenticate = createAuthenticateToken(tokenService);

  // Tanpa token -> 401
  let capturedErr = null;
  authenticate({ headers: {} }, {}, (err) => { capturedErr = err; });
  assert.equal(capturedErr.statusCode, 401);

  // Token valid -> req.user terisi
  const req = { headers: { authorization: 'Bearer valid-token' } };
  let calledNext = false;
  authenticate(req, {}, (err) => {
    assert.equal(err, undefined);
    calledNext = true;
  });
  assert.equal(calledNext, true);
  assert.equal(req.user.role, 'ADMIN');

  // Role tidak diizinkan -> 403
  let rbacErr = null;
  requireRole('DOSEN')(req, {}, (err) => { rbacErr = err; });
  assert.equal(rbacErr.statusCode, 403);
});

test('NotFoundHandler & ErrorHandler: mengembalikan status JSON terstandar', () => {
  let notFoundErr = null;
  notFoundHandler({ method: 'GET', originalUrl: '/api/unknown' }, {}, (err) => {
    notFoundErr = err;
  });
  assert.ok(notFoundErr instanceof AppError);
  assert.equal(notFoundErr.statusCode, 404);

  let statusCode = 0;
  let body = null;
  const mockRes = {
    status(code) {
      statusCode = code;
      return this;
    },
    json(payload) {
      body = payload;
      return this;
    },
  };

  errorHandler(notFoundErr, {}, mockRes, () => {});
  assert.equal(statusCode, 404);
  assert.match(body.message, /tidak ditemukan/);
});
