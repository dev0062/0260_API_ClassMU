const test = require('node:test');
const assert = require('node:assert/strict');

const AuthController = require('../src/controllers/AuthController');
const BroadcastController = require('../src/controllers/BroadcastController');
const JwtTokenService = require('../src/utils/JwtTokenService');
const { createAuthenticateToken } = require('../src/middleware/authMiddleware');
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

test('AuthController: login by Email UMY (via View v_ringkasan_user), register, refresh token, me, dan updateFcmToken', async () => {
  let updatedFcm = null;
  let activeFlag = true;
  let currentPassHash = 'hash:mhs123';
  const calledSql = [];
  const tokenService = new JwtTokenService('unit_test_secret_key_123456', '1h', 'unit_test_refresh_key_123456', '7d');

  const fakeModels = {
    sequelize: {
      async transaction(cb) {
        return cb({});
      },
      async query(sql, opts = {}) {
        calledSql.push(sql);
        if (sql.includes('v_ringkasan_user') && sql.includes('LOWER(email)')) {
          if (opts.replacements?.email === 'dev.alldino.ft24@mail.umy.ac.id') {
            return [
              {
                username: '20240140260',
                status: 'mhs',
                is_active: activeFlag,
                nomor_induk: '20240140260',
                nama_lengkap: 'Dev Alldino Zain',
                email: 'dev.alldino.ft24@mail.umy.ac.id',
              },
            ];
          }
          return [];
        }
        if (sql.includes('v_ringkasan_user') && sql.includes('WHERE username')) {
          if (opts.replacements?.username === '20240140260') {
            return [
              {
                username: '20240140260',
                status: 'mhs',
                is_active: activeFlag,
                nomor_induk: '20240140260',
                nama_lengkap: 'Dev Alldino Zain',
                email: 'dev.alldino.ft24@mail.umy.ac.id',
              },
            ];
          }
          if (opts.replacements?.username === '20240140999') {
            return [
              {
                username: '20240140999',
                status: 'mhs',
                is_active: true,
                nomor_induk: '20240140999',
                nama_lengkap: 'Mhs Baru',
                email: 'baru.ft24@mail.umy.ac.id',
              },
            ];
          }
          return [];
        }
        return [];
      },
    },
    User: {
      async create(payload) {
        return { ...payload };
      },
      async findByPk(username) {
        if (String(username) === '20240140260') {
          return {
            username: '20240140260',
            pass: currentPassHash,
            status: 'mhs',
            is_active: activeFlag,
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

  // Register sebagai ADMIN ditolak (403)
  let adminRegErr = null;
  await controller.register(
    {
      body: {
        nomor_induk: '3404010101900001',
        nama_lengkap: 'Fake Admin',
        email: 'adm9@umy.ac.id',
        password: 'Password123',
        role: 'ADMIN',
      },
    },
    createMockRes(),
    (e) => { adminRegErr = e; }
  );
  assert.equal(adminRegErr.statusCode, 403);

  // Register Mahasiswa UMY berhasil -> 201
  const regRes = createMockRes();
  await controller.register(
    {
      body: {
        nomor_induk: '20240140999',
        nama_lengkap: 'Mhs Baru',
        email: 'baru.ft24@mail.umy.ac.id',
        password: 'Password123',
      },
    },
    regRes,
    () => {}
  );
  assert.equal(regRes.statusCode, 201);
  assert.ok(regRes.body.accessToken);
  assert.ok(regRes.body.refreshToken);
  assert.equal(regRes.body.user.role, 'MAHASISWA');

  // Login bukan format email / domain non-UMY ditolak (400)
  let nonEmailErr = null;
  await controller.login(
    { body: { email: '20240140260', password: 'mhs123' } },
    createMockRes(),
    (e) => { nonEmailErr = e; }
  );
  assert.equal(nonEmailErr.statusCode, 400);

  let nonUmyErr = null;
  await controller.login(
    { body: { email: 'hacker@gmail.com', password: 'Password123' } },
    createMockRes(),
    (e) => { nonUmyErr = e; }
  );
  assert.equal(nonUmyErr.statusCode, 400);

  // Login by Email UMY berhasil via View v_ringkasan_user
  const loginRes = createMockRes();
  await controller.login(
    { body: { email: 'dev.alldino.ft24@mail.umy.ac.id', password: 'mhs123' } },
    loginRes,
    () => {}
  );
  assert.equal(loginRes.body.user.role, 'MAHASISWA');
  assert.equal(loginRes.body.user.email, 'dev.alldino.ft24@mail.umy.ac.id');
  assert.ok(calledSql.some((s) => s.includes('v_ringkasan_user')));

  // Refresh token valid menghasilkan pasangan token baru
  const refreshRes = createMockRes();
  await controller.refresh({ body: { refresh_token: loginRes.body.refreshToken } }, refreshRes, () => {});
  assert.ok(refreshRes.body.accessToken);
  assert.ok(refreshRes.body.refreshToken);

  // Akun nonaktif ditolak 403 saat login
  activeFlag = false;
  let inactiveErr = null;
  await controller.login(
    { body: { email: 'dev.alldino.ft24@mail.umy.ac.id', password: 'mhs123' } },
    createMockRes(),
    (e) => { inactiveErr = e; }
  );
  assert.equal(inactiveErr.statusCode, 403);
  activeFlag = true;

  const meRes = createMockRes();
  await controller.me({ user: { id_user: '20240140260' } }, meRes, () => {});
  assert.equal(meRes.body.id_user, '20240140260');

  const fcmRes = createMockRes();
  await controller.updateFcmToken({ user: { id_user: '20240140260' }, body: { fcm_token: 'token-abc' } }, fcmRes, () => {});
  assert.equal(updatedFcm.values.fcm_token, 'token-abc');

  const clearFcmRes = createMockRes();
  await controller.clearFcmToken({ user: { id_user: '20240140260' } }, clearFcmRes, () => {});
  assert.equal(clearFcmRes.statusCode, 204);
  assert.equal(updatedFcm.values.fcm_token, null);

  // authMiddleware menolak JWT milik akun yang sudah dinonaktifkan Admin
  const validAccess = loginRes.body.accessToken;
  activeFlag = false;
  const guard = createAuthenticateToken(tokenService, { models: fakeModels });
  let middlewareErr = null;
  await guard({ headers: { authorization: `Bearer ${validAccess}` } }, {}, (e) => { middlewareErr = e; });
  assert.equal(middlewareErr.statusCode, 403);
  activeFlag = true;

  // Setelah kata sandi direset, access token & refresh token lama langsung hangus (401)
  currentPassHash = 'hash:PasswordBaru99';
  let pwdRevokedErr = null;
  await guard({ headers: { authorization: `Bearer ${validAccess}` } }, {}, (e) => { pwdRevokedErr = e; });
  assert.equal(pwdRevokedErr.statusCode, 401);

  let refreshRevokedErr = null;
  await controller.refresh(
    { body: { refresh_token: loginRes.body.refreshToken } },
    createMockRes(),
    (e) => { refreshRevokedErr = e; }
  );
  assert.equal(refreshRevokedErr.statusCode, 401);
  currentPassHash = 'hash:mhs123';

  // Brute-force login: percobaan gagal ke-6 langsung ditolak 429
  for (let i = 0; i < 5; i += 1) {
    let failErr = null;
    await controller.login(
      { ip: '10.0.0.5', body: { email: 'dev.alldino.ft24@mail.umy.ac.id', password: 'salah' } },
      createMockRes(),
      (e) => { failErr = e; }
    );
    assert.equal(failErr.statusCode, 401);
  }
  let lockedErr = null;
  await controller.login(
    { ip: '10.0.0.5', body: { email: 'dev.alldino.ft24@mail.umy.ac.id', password: 'mhs123' } },
    createMockRes(),
    (e) => { lockedErr = e; }
  );
  assert.equal(lockedErr.statusCode, 429);
});

test('BroadcastController.detail: membaca dari View v_broadcast_lengkap & v_krs_mahasiswa', async () => {
  const dto = toBroadcastDto({
    broadcastid: 12,
    kodemk: 'TI501',
    nidn: '0415088702',
    judul: 'Detail Info',
    isi_pesan: 'Isi lengkap pengumuman',
    kategori: 'UMUM',
    created_at: '2026-12-15T00:00:00Z',
    updated_at: null,
    attachment_uri: '/api/uploads/foto.jpg',
    attachment_name: 'foto.jpg',
    mataKuliah: { kodemk: 'TI501', namamk: 'PAM', semester: '5' },
    dosen: { nidn: '0415088702', username: 'dosen.pam', namadosen: 'Dosen PAM' },
  });

  assert.equal(dto.id_pengumuman, '12');
  assert.equal(dto.id_mk, 'TI501');
  assert.equal(dto.attachment_uri, '/api/uploads/foto.jpg');

  const calledViews = [];
  const controller = new BroadcastController({
    models: {
      sequelize: {
        async query(sql) {
          calledViews.push(sql);
          if (sql.includes('v_krs_mahasiswa')) {
            return [{ kodemk: 'TI501', semester: '5', kelas: 'A' }];
          }
          if (sql.includes('v_broadcast_lengkap')) {
            return [
              {
                broadcastid: 12,
                kodemk: 'TI501',
                namamk: 'PAM',
                semester: '5',
                kelas: 'A',
                nidn: '0415088702',
                namadosen: 'Dosen PAM',
                dosen_username: 'dosen.pam',
                judul: 'Detail Info',
                isi_pesan: 'Isi lengkap pengumuman',
                kategori: 'UMUM',
                created_at: '2026-12-15T00:00:00Z',
                updated_at: null,
              },
            ];
          }
          return [];
        },
      },
      Mahasiswa: { async findOne() { return { nim: '20240140260', username: '20240140260' }; } },
      Dosen: {},
      Krs: {},
      MataKuliah: {},
      InfoBroadcast: {},
    },
  });

  const detailRes = createMockRes();
  await controller.detail(
    { user: { id_user: '20240140260', role: 'MAHASISWA' }, params: { id: '12' }, query: {} },
    detailRes,
    () => {}
  );
  assert.equal(detailRes.body.id_pengumuman, '12');
  assert.equal(detailRes.body.kelas, 'A');
  assert.ok(calledViews.some((s) => s.includes('v_krs_mahasiswa')));
  assert.ok(calledViews.some((s) => s.includes('v_broadcast_lengkap')));
});
