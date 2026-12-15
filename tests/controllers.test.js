const test = require('node:test');
const assert = require('node:assert/strict');

const UserController = require('../src/controllers/UserController');
const CourseController = require('../src/controllers/CourseController');
const BroadcastController = require('../src/controllers/BroadcastController');
const HealthController = require('../src/controllers/HealthController');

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

test('UserController, CourseController, BroadcastController, & HealthController terhubung ke Models Sequelize', async () => {
  const userCtrl = new UserController({
    models: {
      User: {
        async findAll() {
          return [
            {
              userid: 1,
              username: '20240140260',
              status: 'mhs',
              mahasiswaProfile: { nim: '20240140260', namamhs: 'Zain', email: 'zain@student.umy.ac.id' },
            },
          ];
        },
      },
    },
    passwordHasher: { async hash(p) { return `hash:${p}`; } },
  });

  const listRes = createMockRes();
  await userCtrl.list({ query: { search: 'zain', role: 'MAHASISWA' } }, listRes, () => {});
  assert.equal(listRes.body.length, 1);
  assert.equal(listRes.body[0].role, 'MAHASISWA');

  let selfDeleteErr = null;
  await userCtrl.remove({ user: { id_user: '1' }, params: { id: '1' } }, createMockRes(), (e) => { selfDeleteErr = e; });
  assert.equal(selfDeleteErr.statusCode, 400);

  const courseCtrl = new CourseController({
    models: {
      MataKuliah: {
        async findAll() {
          return [
            {
              mkid: 1,
              kodemk: 'TI501',
              namamk: 'PAM',
              kelas: 'A',
              userid: 2,
              dosenUser: { dosenProfile: { namadosen: 'Dosen PAM' } },
            },
          ];
        },
      },
      Krs: {},
      User: {},
      Dosen: {},
    },
  });
  const courseRes = createMockRes();
  await courseCtrl.list({ user: { id_user: '2', role: 'DOSEN' } }, courseRes, () => {});
  assert.equal(courseRes.body.length, 1);
  assert.equal(courseRes.body[0].kode_mk, 'TI501');

  const bcCtrl = new BroadcastController({
    models: {
      InfoBroadcast: {
        async findOne({ where }) {
          return where.mkid ? { broadcastid: 5 } : null;
        },
      },
      Dosen: {},
      MataKuliah: {},
      Krs: { async findAll() { return [{ mkid: 3 }]; } },
    },
  });
  const readRes = createMockRes();
  await bcCtrl.markRead({ user: { id_user: '1', role: 'MAHASISWA' }, params: { id: '5' } }, readRes, () => {});
  assert.equal(readRes.statusCode, 204);
  assert.equal(readRes.sent, true);

  const healthCtrl = new HealthController({ sequelize: { async authenticate() {} } });
  const healthRes = createMockRes();
  await healthCtrl.check({}, healthRes);
  assert.equal(healthRes.body.status, 'ok');
  assert.equal(healthRes.body.database, 'connected');
});
