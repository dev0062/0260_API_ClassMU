const test = require('node:test');
const assert = require('node:assert/strict');

const AuthController = require('../src/controllers/AuthController');
const BroadcastController = require('../src/controllers/BroadcastController');
const JwtTokenService = require('../src/utils/JwtTokenService');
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

test('AuthController: register, login (cek is_active), refresh token, me, dan updateFcmToken', async () => {
  let updatedFcm = null;
  let activeFlag = true;
  const tokenService = new JwtTokenService('unit_test_secret_key_123456', '1h', 'unit_test_refresh_key_123456', '7d');

  const fakeModels = {
    sequelize: {
      async transaction(cb) {
        return cb({});
      },
    },
    User: {
      async findOne() {
        return {
          userid: 1,
          username: '20240140260',
          pass: 'hash:mhs123',
          status: 'mhs',
          is_active: activeFlag,
          mahasiswaProfile: {
            mhsid: 1,
            userid: 1,
            nim: '20240140260',
            namamhs: 'Dev Alldino Zain',
            email: 'zain@student.umy.ac.id',
          },
        };
      },
      async create(payload) {
        return { userid: 9, ...payload };
      },
      async findByPk(id) {
        if (String(id) === '1') {
          return {
            userid: 1,
            username: '20240140260',
            status: 'mhs',
            is_active: activeFlag,
            mahasiswaProfile: {
              nim: '20240140260',
              namamhs: 'Dev Alldino Zain',
              email: 'zain@student.umy.ac.id',
            },
          };
        }
        if (String(id) === '9') {
          return {
            userid: 9,
            username: '20240140999',
            status: 'mhs',
            is_active: true,
            mahasiswaProfile: {
              nim: '20240140999',
              namamhs: 'Mhs Baru',
              email: 'baru@student.umy.ac.id',
            },
          };
        }
        return null;
      },
    },
    Admin: { async findOne() { return null; } },
    Dosen: { async findOne() { return null; }, async create() {} },
    Mahasiswa: {
      async findOne() { return null; },
      async create() {},
      async update(values, opts) {
        updatedFcm = { values, opts };
        return [1];
      },
    },
  };

  const controller = new AuthController({
    models: fakeModels,
    passwordHasher: {
      async hash(plain) { return `hash:${plain}`; },
      async compare(plain, hash) { return hash === `hash:${plain}`; },
    },
    tokenService,
  });

  // Register sebagai ADMIN harus ditolak (403)
  let adminRegErr = null;
  await controller.register(
    {
      body: {
        nomor_induk: 'adm9',
        nama_lengkap: 'Fake Admin',
        email: 'adm9@umy.ac.id',
        password: 'password123',
        role: 'ADMIN',
      },
    },
    createMockRes(),
    (e) => { adminRegErr = e; }
  );
  assert.equal(adminRegErr.statusCode, 403);

  // Register Mahasiswa berhasil -> 201 + accessToken + refreshToken
  const regRes = createMockRes();
  await controller.register(
    {
      body: {
        nomor_induk: '20240140999',
        nama_lengkap: 'Mhs Baru',
        email: 'baru@student.umy.ac.id',
        password: 'password123',
      },
    },
    regRes,
    () => {}
  );
  assert.equal(regRes.statusCode, 201);
  assert.ok(regRes.body.accessToken);
  assert.ok(regRes.body.refreshToken);
  assert.equal(regRes.body.user.role, 'MAHASISWA');

  // Login normal berhasil
  const loginRes = createMockRes();
  await controller.login({ body: { nomor_induk: '20240140260', password: 'mhs123' } }, loginRes, () => {});
  assert.equal(loginRes.body.user.role, 'MAHASISWA');
  assert.ok(loginRes.body.refreshToken);

  // Refresh token dengan accessToken harus ditolak (401)
  let wrongRefreshErr = null;
  await controller.refresh(
    { body: { refresh_token: loginRes.body.accessToken } },
    createMockRes(),
    (e) => { wrongRefreshErr = e; }
  );
  assert.equal(wrongRefreshErr.statusCode, 401);

  // Refresh token valid menghasilkan pasangan token baru
  const refreshRes = createMockRes();
  await controller.refresh({ body: { refresh_token: loginRes.body.refreshToken } }, refreshRes, () => {});
  assert.ok(refreshRes.body.accessToken);
  assert.ok(refreshRes.body.refreshToken);

  // Akun nonaktif ditolak 403 saat login
  activeFlag = false;
  let inactiveErr = null;
  await controller.login({ body: { nomor_induk: '20240140260', password: 'mhs123' } }, createMockRes(), (e) => { inactiveErr = e; });
  assert.equal(inactiveErr.statusCode, 403);
  activeFlag = true;

  const meRes = createMockRes();
  await controller.me({ user: { id_user: '1' } }, meRes, () => {});
  assert.equal(meRes.body.id_user, '1');

  const fcmRes = createMockRes();
  await controller.updateFcmToken({ user: { id_user: '1' }, body: { fcm_token: 'token-abc' } }, fcmRes, () => {});
  assert.equal(updatedFcm.values.fcm_token, 'token-abc');
});

test('BroadcastController.detail & toggleReaction: memetakan reaksi & status baca DetailBroadcast', async () => {
  const dto = toBroadcastDto({
    broadcastid: 12,
    mkid: 3,
    judul: 'Detail Info',
    isi_pesan: 'Isi lengkap pengumuman',
    kategori: 'UMUM',
    created_at: '2026-12-15T00:00:00Z',
    updated_at: null,
    attachment_uri: '/api/uploads/foto.jpg',
    attachment_name: 'foto.jpg',
    mataKuliah: { kodemk: 'TI501', namamk: 'PAM', kelas: 'A' },
    dosen: { dosenid: 2, userid: 5, namadosen: 'Dosen PAM' },
    details: [{ userid: 1, is_read: true, read_at: '2026-12-15T01:00:00Z', reaction: '👍' }],
  }, '1');

  assert.equal(dto.id_pengumuman, '12');
  assert.equal(dto.is_read, true);
  assert.equal(dto.attachment_uri, '/api/uploads/foto.jpg');
  assert.deepEqual(dto.reactions_by_user, { '1': '👍' });

  let savedReaction = null;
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
            details: [],
          };
        },
      },
      DetailBroadcast: {
        async findOne() { return null; },
        async create(payload) { savedReaction = payload.reaction; return payload; },
        async findAll() { return [{ userid: 1, reaction: savedReaction }]; },
      },
      Dosen: {},
      MataKuliah: {},
    },
  });

  const reactRes = createMockRes();
  await controller.toggleReaction(
    { user: { id_user: '1', role: 'MAHASISWA' }, params: { id: '12' }, body: { emoji: '❤️' } },
    reactRes,
    () => {}
  );
  assert.equal(reactRes.body.reaction, '❤️');
  assert.deepEqual(reactRes.body.reactions_by_user, { '1': '❤️' });
});
