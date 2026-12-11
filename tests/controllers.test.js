const test = require('node:test');
const assert = require('node:assert/strict');

const AuthController = require('../src/interfaces/http/controllers/AuthController');
const UserController = require('../src/interfaces/http/controllers/UserController');
const CourseController = require('../src/interfaces/http/controllers/CourseController');
const BroadcastController = require('../src/interfaces/http/controllers/BroadcastController');
const HealthController = require('../src/interfaces/http/controllers/HealthController');

function createMockRes() {
  return {
    statusCode: 200,
    body: null,
    sent: false,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
    send() {
      this.sent = true;
      return this;
    },
  };
}

test('HTTP Controllers: Auth, User, Course, Broadcast, dan Health mendelegasikan request ke Use Cases', async () => {
  const authCtrl = new AuthController({
    loginUseCase: { async execute() { return { token: 'jwt-ok', user: { id_user: '1' } }; } },
  });
  const authRes = createMockRes();
  await authCtrl.login({ body: { nomor_induk: 'ADM001', password: 'secret' } }, authRes, () => {});
  assert.equal(authRes.body.token, 'jwt-ok');

  let receivedQuery = null;
  const userCtrl = new UserController({
    manageUsersUseCase: {
      async listUsers(q) { receivedQuery = q; return [{ id_user: '1' }]; },
      async createUser() { return { id_user: '2' }; },
      async deleteUser() {},
    },
  });
  const listRes = createMockRes();
  await userCtrl.list({ query: { search: 'zain', role: 'MAHASISWA' } }, listRes, () => {});
  assert.deepEqual(receivedQuery, { search: 'zain', role: 'MAHASISWA' });
  assert.equal(listRes.body.length, 1);

  const createRes = createMockRes();
  await userCtrl.create({ body: {} }, createRes, () => {});
  assert.equal(createRes.statusCode, 201);

  const courseCtrl = new CourseController({
    getCoursesByRoleUseCase: { async execute() { return [{ id_mk: '1' }]; } },
  });
  const courseRes = createMockRes();
  await courseCtrl.list({ user: { id_user: '1', role: 'DOSEN' } }, courseRes, () => {});
  assert.equal(courseRes.body.length, 1);

  const bcCtrl = new BroadcastController({
    manageBroadcastsUseCase: {
      async markRead() {},
    },
  });
  const readRes = createMockRes();
  await bcCtrl.markRead({ user: { id_user: '1', role: 'MAHASISWA' }, params: { id: '5' } }, readRes, () => {});
  assert.equal(readRes.statusCode, 204);
  assert.equal(readRes.sent, true);

  const healthCtrl = new HealthController({ pool: { async query() { return { rows: [1] }; } } });
  const healthRes = createMockRes();
  await healthCtrl.check({}, healthRes);
  assert.equal(healthRes.body.status, 'ok');
  assert.equal(healthRes.body.database, 'connected');
});
