const test = require('node:test');
const assert = require('node:assert/strict');

const AuthController = require('../src/controllers/AuthController');
const BroadcastController = require('../src/controllers/BroadcastController');
const { toBroadcastDto } = require('../src/utils/dtoMapper');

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

test('AuthController: login, me, dan updateFcmToken memvalidasi input dan profil Sequelize', async () => {
  let updatedFcm = null;
  const fakeModels = {
    User: {
      async findOne() {
        return {
          userid: 1,
          username: '20240140260',
          pass: 'hash:mhs123',
          status: 'mhs',
          mahasiswaProfile: {
            mhsid: 1,
            userid: 1,
            nim: '20240140260',
            namamhs: 'Dev Alldino Zain',
            email: 'zain@student.umy.ac.id',
          },
        };
      },
      async findByPk(id) {
        if (String(id) === '1') {
          return {
            userid: 1,
            username: '20240140260',
            status: 'mhs',
            mahasiswaProfile: {
              nim: '20240140260',
              namamhs: 'Dev Alldino Zain',
              email: 'zain@student.umy.ac.id',
            },
          };
        }
        return null;
      },
    },
    Admin: { async findOne() { return null; } },
    Dosen: { async findOne() { return null; } },
    Mahasiswa: {
      async findOne() { return null; },
      async update(values, opts) {
        updatedFcm = { values, opts };
        return [1];
      },
    },
  };

  const controller = new AuthController({
    models: fakeModels,
    passwordHasher: { async compare(plain, hash) { return hash === `hash:${plain}`; } },
    tokenService: { sign(payload) { return `jwt-${payload.id_user}-${payload.role}`; } },
  });

  let emptyErr = null;
  await controller.login({ body: { nomor_induk: '', password: '' } }, createMockRes(), (e) => { emptyErr = e; });
  assert.equal(emptyErr.statusCode, 400);

  const loginRes = createMockRes();
  await controller.login({ body: { nomor_induk: '20240140260', password: 'mhs123' } }, loginRes, () => {});
  assert.equal(loginRes.body.token, 'jwt-1-MAHASISWA');
  assert.equal(loginRes.body.user.role, 'MAHASISWA');
  assert.equal(loginRes.body.user.nomor_induk, '20240140260');

  const meRes = createMockRes();
  await controller.me({ user: { id_user: '1' } }, meRes, () => {});
  assert.equal(meRes.body.id_user, '1');

  const fcmRes = createMockRes();
  await controller.updateFcmToken({ user: { id_user: '1' }, body: { fcm_token: 'token-abc' } }, fcmRes, () => {});
  assert.equal(updatedFcm.values.fcm_token, 'token-abc');
  assert.match(fcmRes.body.message, /berhasil/);
});

test('BroadcastController.detail & toBroadcastDto: memetakan infobroadcast ke JSON DTO', async () => {
  const dto = toBroadcastDto({
    broadcastid: 12,
    mkid: 3,
    judul: 'Detail Info',
    isi_pesan: 'Isi lengkap pengumuman',
    kategori: 'UMUM',
    created_at: '2026-12-15T00:00:00Z',
    updated_at: null,
    mataKuliah: { kodemk: 'TI501', namamk: 'PAM', kelas: 'A' },
    dosen: { dosenid: 2, userid: 5, namadosen: 'Dosen PAM' },
  });
  assert.equal(dto.id_pengumuman, '12');
  assert.equal(dto.id_dosen, '5');
  assert.equal(dto.kode_mk, 'TI501');

  const controller = new BroadcastController({
    models: {
      Krs: { async findAll() { return [{ mkid: 3 }]; } },
      InfoBroadcast: {
        async findOne() {
          return {
            broadcastid: 12,
            mkid: 3,
            judul: 'Detail Info',
            isi_pesan: 'Isi lengkap pengumuman',
            kategori: 'UMUM',
            created_at: '2026-12-15T00:00:00Z',
            mataKuliah: { kodemk: 'TI501', namamk: 'PAM', kelas: 'A' },
            dosen: { dosenid: 2, userid: 5, namadosen: 'Dosen PAM' },
          };
        },
      },
      Dosen: {},
      MataKuliah: {},
    },
  });

  let adminErr = null;
  await controller.detail({ user: { id_user: '1', role: 'ADMIN' }, params: { id: '12' } }, createMockRes(), (e) => { adminErr = e; });
  assert.equal(adminErr.statusCode, 403);

  const detailRes = createMockRes();
  await controller.detail({ user: { id_user: '1', role: 'MAHASISWA' }, params: { id: '12' } }, detailRes, () => {});
  assert.equal(detailRes.body.id_pengumuman, '12');
});
