const test = require('node:test');
const assert = require('node:assert/strict');

const UserController = require('../src/controllers/UserController');
const CourseController = require('../src/controllers/CourseController');
const KrsController = require('../src/controllers/KrsController');
const BroadcastController = require('../src/controllers/BroadcastController');
const UploadController = require('../src/controllers/UploadController');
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

test('CRUDS Controllers: User, Course, Krs, Broadcast, Upload, & Health terhubung ke Sequelize Models', async () => {
  const userCtrl = new UserController({
    models: {
      User: {
        async findAll() {
          return [
            {
              userid: 1,
              username: '20240140260',
              status: 'mhs',
              is_active: true,
              mahasiswaProfile: { nim: '20240140260', namamhs: 'Zain', email: 'zain@student.umy.ac.id' },
            },
          ];
        },
        async findByPk(id) {
          return {
            userid: Number(id),
            username: '20240140260',
            status: 'mhs',
            is_active: true,
            mahasiswaProfile: { nim: '20240140260', namamhs: 'Zain', email: 'zain@student.umy.ac.id' },
            async update(vals) { Object.assign(this, vals); },
          };
        },
      },
    },
    passwordHasher: { async hash(p) { return `hash:${p}`; } },
  });

  const listRes = createMockRes();
  await userCtrl.list({ query: { search: 'zain', role: 'MAHASISWA' } }, listRes, () => {});
  assert.equal(listRes.body.length, 1);

  const toggleRes = createMockRes();
  await userCtrl.toggleStatus({ user: { id_user: '99' }, params: { id: '1' }, body: { is_active: false } }, toggleRes, () => {});
  assert.equal(toggleRes.body.is_active, false);

  let selfDeactivateErr = null;
  await userCtrl.toggleStatus({ user: { id_user: '1' }, params: { id: '1' }, body: { is_active: false } }, createMockRes(), (e) => { selfDeactivateErr = e; });
  assert.equal(selfDeactivateErr.statusCode, 400);

  // CourseController CRUDS
  const courseCtrl = new CourseController({
    models: {
      User: { async findOne() { return { userid: 2, status: 'dosen' }; } },
      Dosen: {},
      Krs: {},
      MataKuliah: {
        async findAll() {
          return [{ mkid: 1, kodemk: 'TI501', namamk: 'PAM', kelas: 'A', userid: 2, dosenUser: { dosenProfile: { namadosen: 'Dosen PAM' } } }];
        },
        async create(payload) { return { mkid: 7, ...payload }; },
        async findByPk(id) {
          return { mkid: Number(id), kodemk: 'TI502', namamk: 'Web Service', kelas: 'A', userid: 2, dosenUser: { dosenProfile: { namadosen: 'Dosen PAM' } } };
        },
        async destroy() { return 1; },
      },
    },
  });
  const courseCreateRes = createMockRes();
  await courseCtrl.create({ body: { kode_mk: 'TI502', nama_mk: 'Web Service', kelas: 'A', id_dosen: '2' } }, courseCreateRes, () => {});
  assert.equal(courseCreateRes.statusCode, 201);
  assert.equal(courseCreateRes.body.kode_mk, 'TI502');

  // KrsController CRUDS
  const krsCtrl = new KrsController({
    models: {
      User: { async findOne() { return { userid: 3, status: 'mhs' }; } },
      Mahasiswa: {},
      MataKuliah: { async findByPk() { return { mkid: 1, kodemk: 'TI501', namamk: 'PAM', kelas: 'A' }; } },
      Krs: {
        async create(payload) { return { krsid: 11, ...payload }; },
        async findByPk(id) {
          return {
            krsid: Number(id),
            userid: 3,
            mkid: 1,
            semester: '2026/2027 Ganjil',
            mataKuliah: { kodemk: 'TI501', namamk: 'PAM', kelas: 'A' },
            mahasiswaUser: { username: '20240140260', mahasiswaProfile: { nim: '20240140260', namamhs: 'Zain' } },
          };
        },
      },
    },
  });
  const krsCreateRes = createMockRes();
  await krsCtrl.create(
    { user: { id_user: '3', role: 'MAHASISWA' }, body: { id_mk: '1', semester: '2026/2027 Ganjil' } },
    krsCreateRes,
    () => {}
  );
  assert.equal(krsCreateRes.statusCode, 201);
  assert.equal(krsCreateRes.body.kode_mk, 'TI501');

  // Broadcast markRead
  const bcCtrl = new BroadcastController({
    models: {
      InfoBroadcast: {
        async findOne({ where }) {
          return where.mkid ? { broadcastid: 5 } : null;
        },
      },
      DetailBroadcast: {
        async findOne() { return null; },
        async create() {},
      },
      Dosen: {},
      MataKuliah: {},
      Krs: { async findAll() { return [{ mkid: 3 }]; } },
    },
  });
  const readRes = createMockRes();
  await bcCtrl.markRead({ user: { id_user: '1', role: 'MAHASISWA' }, params: { id: '5' } }, readRes, () => {});
  assert.equal(readRes.statusCode, 204);

  // UploadController
  const uploadCtrl = new UploadController();
  const upRes = createMockRes();
  await uploadCtrl.upload(
    { file: { filename: '123-foto.jpg', originalname: 'foto.jpg', mimetype: 'image/jpeg', size: 1024 } },
    upRes,
    () => {}
  );
  assert.equal(upRes.statusCode, 201);
  assert.equal(upRes.body.url, '/api/uploads/123-foto.jpg');

  const healthCtrl = new HealthController({ sequelize: { async authenticate() {} } });
  const healthRes = createMockRes();
  await healthCtrl.check({}, healthRes);
  assert.equal(healthRes.body.status, 'ok');
  assert.equal(healthRes.body.database, 'connected');
});

test('SRS Active Semester: Mahasiswa otomatis mendapat MK & broadcast semester berjalan terbaru', async () => {
  const mixedKrsRows = [
    {
      mkid: 10,
      semester: '2024/2025 Ganjil',
      mataKuliah: { mkid: 10, kodemk: 'TI101', namamk: 'Algoritma', kelas: 'A', userid: 2 },
    },
    {
      mkid: 20,
      semester: '2025/2026 Genap',
      mataKuliah: { mkid: 20, kodemk: 'TI401', namamk: 'Basdat', kelas: 'A', userid: 2 },
    },
    {
      mkid: 30,
      semester: '2026/2027 Ganjil',
      mataKuliah: { mkid: 30, kodemk: 'TI501', namamk: 'PAM', kelas: 'A', userid: 2 },
    },
  ];

  const courseCtrl = new CourseController({
    models: {
      User: {},
      Dosen: {},
      MataKuliah: {},
      Krs: { async findAll() { return mixedKrsRows; } },
    },
  });
  const courseRes = createMockRes();
  await courseCtrl.list({ user: { id_user: '3', role: 'MAHASISWA' }, query: {} }, courseRes, () => {});
  assert.equal(courseRes.body.length, 1);
  assert.equal(courseRes.body[0].id_mk, '30');
  assert.equal(courseRes.body[0].semester, '2026/2027 Ganjil');

  let capturedWhere = null;
  const bcCtrl = new BroadcastController({
    models: {
      Krs: { async findAll() { return mixedKrsRows.map(({ mkid, semester }) => ({ mkid, semester })); } },
      InfoBroadcast: {
        async findAll({ where }) {
          capturedWhere = where;
          return [
            {
              broadcastid: 77,
              mkid: 30,
              judul: 'Info PAM',
              isi_pesan: 'Jadwal tetap',
              kategori: 'JADWAL',
              created_at: new Date(),
              mataKuliah: { mkid: 30, kodemk: 'TI501', namamk: 'PAM', kelas: 'A' },
              dosen: { dosenid: 2, userid: 2, namadosen: 'Dosen PAM' },
              details: [],
            },
          ];
        },
      },
      DetailBroadcast: {},
      Dosen: {},
      MataKuliah: {},
    },
  });
  const bcRes = createMockRes();
  await bcCtrl.list({ user: { id_user: '3', role: 'MAHASISWA' }, query: {} }, bcRes, () => {});
  assert.equal(bcRes.statusCode, 200);
  assert.equal(bcRes.body.length, 1);
  const inSym = Object.getOwnPropertySymbols(capturedWhere.mkid)[0];
  assert.deepEqual(capturedWhere.mkid[inSym], [30]);
});
