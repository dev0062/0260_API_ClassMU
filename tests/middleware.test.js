const test = require('node:test');
const assert = require('node:assert/strict');
const multer = require('multer');

const { createAuthenticateToken, requireRole } = require('../src/middleware/authMiddleware');
const notFoundHandler = require('../src/middleware/notFoundHandler');
const errorHandler = require('../src/middleware/errorHandler');
const AppError = require('../src/utils/AppError');

test('Auth & RBAC Middleware: memvalidasi header Bearer JWT dan pembatasan role (SRS 4.4 & 5.3)', () => {
  const tokenService = {
    verify(token) {
      if (token === 'valid-token') return { id_user: '1', role: 'ADMIN' };
      throw new Error('invalid');
    },
  };
  const authenticate = createAuthenticateToken(tokenService);

  let capturedErr = null;
  authenticate({ headers: {} }, {}, (err) => { capturedErr = err; });
  assert.equal(capturedErr.statusCode, 401);

  const req = { headers: { authorization: 'Bearer valid-token' } };
  let calledNext = false;
  authenticate(req, {}, (err) => {
    assert.equal(err, undefined);
    calledNext = true;
  });
  assert.equal(calledNext, true);
  assert.equal(req.user.role, 'ADMIN');

  let rbacErr = null;
  requireRole('DOSEN')(req, {}, (err) => { rbacErr = err; });
  assert.equal(rbacErr.statusCode, 403);
});

test('NotFoundHandler & ErrorHandler: mengembalikan status JSON untuk AppError, Unique Constraint, dan Trigger PG', () => {
  let notFoundErr = null;
  notFoundHandler({ method: 'GET', originalUrl: '/api/unknown' }, {}, (err) => {
    notFoundErr = err;
  });
  assert.ok(notFoundErr instanceof AppError);
  assert.equal(notFoundErr.statusCode, 404);

  const makeMockRes = () => {
    const out = { statusCode: 0, body: null };
    out.status = (code) => { out.statusCode = code; return out; };
    out.json = (payload) => { out.body = payload; return out; };
    return out;
  };

  const res404 = makeMockRes();
  errorHandler(notFoundErr, {}, res404, () => {});
  assert.equal(res404.statusCode, 404);

  const res409 = makeMockRes();
  errorHandler({ name: 'SequelizeUniqueConstraintError', original: { code: '23505' } }, {}, res409, () => {});
  assert.equal(res409.statusCode, 409);

  const resTrigger = makeMockRes();
  errorHandler({ original: { code: 'P0001', message: 'Pelanggaran SRS' } }, {}, resTrigger, () => {});
  assert.equal(resTrigger.statusCode, 400);
  assert.equal(resTrigger.body.message, 'Pelanggaran SRS');

  const resTrunc = makeMockRes();
  errorHandler({ original: { code: '22001', message: 'value too long for type character varying(50)' } }, {}, resTrunc, () => {});
  assert.equal(resTrunc.statusCode, 400);

  const resRestrict = makeMockRes();
  errorHandler({ original: { code: '23001', message: 'violates RESTRICT setting of foreign key constraint' } }, {}, resRestrict, () => {});
  assert.equal(resRestrict.statusCode, 400);
  assert.match(resRestrict.body.message, /masih berelasi/);

  const resMulter = makeMockRes();
  errorHandler(new multer.MulterError('LIMIT_FILE_SIZE'), {}, resMulter, () => {});
  assert.equal(resMulter.statusCode, 400);
  assert.match(resMulter.body.message, /2 MB/);
});
