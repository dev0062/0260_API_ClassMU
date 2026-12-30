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

test('CRUDS Controllers: User (View & SP), Course, Krs, Broadcast, Upload, & Health', async () => {
  const executedSql = [];
  const userCtrl = new UserController({
    models: {
      sequelize: {
        async query(sql) {
          executedSql.push(sql);
          if (sql.includes('v_ringkasan_user')) {
            return [
              {
                username: '20240140260',
                status: 'mhs',
                is_active: true,
                nomor_induk: '20240140260',
                nama_lengkap: 'Zain',
                email: 'dev.alldino.ft24@mail.umy.ac.id',
              },
            ];
          }
          return [];
        },
      },
      User: {
        async findByPk(username) {
          return {
            username: String(username),
            status: 'mhs',
            is_active: true,
            mahasiswaProfile: {
              nim: '20240140260',
              namamhs: 'Zain',
              email: 'dev.alldino.ft24@mail.umy.ac.id',
            },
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
  assert.ok(executedSql.some((s) => s.includes('v_ringkasan_user')));

  // Nonaktifkan mahasiswa memanggil SP sp_nonaktifkan_mahasiswa
  const toggleRes = createMockRes();
  await userCtrl.toggleStatus(
    { user: { id_user: 'admin.tu' }, params: { id: '20240140260' }, body: { is_active: false } },
    toggleRes,
    () => {}
  );
  assert.equal(toggleRes.body.is_active, false);
  assert.ok(executedSql.some((s) => s.includes('sp_nonaktifkan_mahasiswa')));

  let selfDeactivateErr = null;
  await userCtrl.toggleStatus(
    { user: { id_user: '20240140260' }, params: { id: '20240140260' }, body: { is_active: false } },
    createMockRes(),
    (e) => { selfDeactivateErr = e; }
  );
  assert.equal(selfDeactivateErr.statusCode, 400);

  // CourseController CRUDS (PK kodemk, FK nidn, semester 1-14)
  const courseCtrl = new CourseController({
    models: {
      Dosen: { async findOne() { return { nidn: '0415088702', username: 'dosen.pam', namadosen: 'Dosen PAM' }; } },
      Mahasiswa: {},
      Krs: {},
      MataKuliah: {
        async findAll() {
          return [{ kodemk: 'TI501', namamk: 'PAM', semester: '5', nidn: '0415088702', dosen: { username: 'dosen.pam', namadosen: 'Dosen PAM' } }];
        },
        async create(payload) { return { ...payload }; },
        async findByPk(kode) {
          return { kodemk: String(kode), namamk: 'Web Service', semester: '5', nidn: '0415088702', dosen: { username: 'dosen.pam', namadosen: 'Dosen PAM' } };
        },
        async destroy() { return 1; },
      },
    },
  });
  const courseCreateRes = createMockRes();
  await courseCtrl.create(
    { body: { kode_mk: 'TI502', nama_mk: 'Web Service', semester: '5', id_dosen: '0415088702' } },
    courseCreateRes,
    () => {}
  );
  assert.equal(courseCreateRes.statusCode, 201);
  assert.equal(courseCreateRes.body.kode_mk, 'TI502');
  assert.equal(courseCreateRes.body.semester, '5');

  // KrsController CRUDS (nim, kodemk, kelas)
  const krsCtrl = new KrsController({
    models: {
      Mahasiswa: { async findOne() { return { nim: '20240140260', username: '20240140260', namamhs: 'Zain' }; } },
      MataKuliah: { async findByPk() { return { kodemk: 'TI501', namamk: 'PAM', semester: '5' }; } },
      Krs: {
        async create(payload) { return { krsid: 11, ...payload }; },
        async findByPk(id) {
          return {
            krsid: Number(id),
            nim: '20240140260',
            kodemk: 'TI501',
            kelas: 'A',
            mataKuliah: { kodemk: 'TI501', namamk: 'PAM', semester: '5' },
            mahasiswa: { nim: '20240140260', username: '20240140260', namamhs: 'Zain' },
          };
        },
      },
    },
  });
  const krsCreateRes = createMockRes();
  await krsCtrl.create(
    { user: { id_user: '20240140260', role: 'MAHASISWA' }, body: { id_mk: 'TI501', kelas: 'A' } },
    krsCreateRes,
    () => {}
  );
  assert.equal(krsCreateRes.statusCode, 201);
  assert.equal(krsCreateRes.body.kode_mk, 'TI501');
  assert.equal(krsCreateRes.body.kelas, 'A');

  // KrsController menolak kelas non-huruf (contoh: '12')
  let invalidKrsKelasErr = null;
  await krsCtrl.create(
    { user: { id_user: 'admin', role: 'ADMIN' }, body: { nim: '20240140260', id_mk: 'TI501', kelas: '12' } },
    createMockRes(),
    (e) => { invalidKrsKelasErr = e; }
  );
  assert.equal(invalidKrsKelasErr.statusCode, 400);

  // UserController.update menolak perubahan role user
  let roleChangeErr = null;
  await userCtrl.update(
    {
      user: { id_user: 'admin.tu' },
      params: { id: '20240140260' },
      body: {
        nomor_induk: '0518048501',
        nama_lengkap: 'Zain Dosen',
        email: 'zain@mail.umy.ac.id',
        role: 'DOSEN',
        is_active: true,
      },
    },
    createMockRes(),
    (e) => { roleChangeErr = e; }
  );
  assert.equal(roleChangeErr.statusCode, 400);

  // UserController.create untuk Dosen meneruskan MK, semester, & kelas ke SP sp_tambah_dosen
  const spCalls = [];
  const spUserCtrl = new UserController({
    models: {
      sequelize: {
        async query(sql, opts) {
          spCalls.push({ sql, replacements: opts?.replacements || {} });
          if (sql.includes('SELECT namamk FROM matakuliah')) return [{ namamk: 'PAM' }];
          return [];
        },
      },
      User: {
        async findByPk(username) {
          return {
            username: String(username),
            status: 'dosen',
            is_active: true,
            dosenProfile: { nidn: '0512345678', namadosen: 'Dosen Baru', email: 'baru@mail.umy.ac.id' },
          };
        },
      },
    },
    passwordHasher: { async hash(p) { return `hash:${p}`; } },
  });
  const createDosenRes = createMockRes();
  await spUserCtrl.create(
    {
      body: {
        nomor_induk: '0512345678',
        nama_lengkap: 'Dosen Baru',
        email: 'baru@mail.umy.ac.id',
        password: 'Password123',
        role: 'DOSEN',
        kode_mk: 'TI502',
        nama_mk: 'Pengembangan Aplikasi Mobile',
        semester: '5',
        kelas: 'a, b',
      },
    },
    createDosenRes,
    (err) => { if (err) throw err; }
  );
  assert.equal(createDosenRes.statusCode, 201);
  const dosenSp = spCalls.find((c) => c.sql.includes('CALL sp_tambah_dosen'));
  assert.ok(dosenSp);
  assert.equal(dosenSp.replacements.kodemk, 'TI502');
  assert.equal(dosenSp.replacements.kelas, 'A,B');

  // Broadcast markRead -> 204
  const bcCtrl = new BroadcastController({ models: {} });
  const readRes = createMockRes();
  await bcCtrl.markRead({ user: { id_user: '20240140260', role: 'MAHASISWA' }, params: { id: '5' } }, readRes, () => {});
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

test('SRS Lintas Semester & MKWU: Mahasiswa mendapat seluruh KRS aktif (MKWU sem 1 + sem 5) kecuali disaring semester eksplisit', async () => {
  const mixedViewKrs = [
    { krsid: 1, nim: '20240140260', namamhs: 'Zain', kodemk: 'MKWU1', namamk: 'Agama', semester: '1', kelas: 'AA', nidn: '0415088702', namadosen: 'Dosen A' },
    { krsid: 2, nim: '20240140260', namamhs: 'Zain', kodemk: 'TI301', namamk: 'Basdat (Ngulang)', semester: '3', kelas: 'A', nidn: '0415088702', namadosen: 'Dosen A' },
    { krsid: 3, nim: '20240140260', namamhs: 'Zain', kodemk: 'TI501', namamk: 'PAM', semester: '5', kelas: 'B', nidn: '0415088702', namadosen: 'Dosen PAM' },
  ];

  const courseCtrl = new CourseController({
    models: {
      sequelize: {
        async query(sql) {
          if (sql.includes('v_krs_mahasiswa')) return mixedViewKrs;
          return [];
        },
      },
      Mahasiswa: { async findOne() { return { nim: '20240140260', username: '20240140260' }; } },
      Dosen: {},
      MataKuliah: {},
      Krs: {},
    },
  });
  const courseRes = createMockRes();
  await courseCtrl.list({ user: { id_user: '20240140260', role: 'MAHASISWA' }, query: {} }, courseRes, () => {});
  assert.equal(courseRes.body.length, 3);
  assert.deepEqual(courseRes.body.map((c) => c.id_mk), ['MKWU1', 'TI301', 'TI501']);

  const filteredCourseRes = createMockRes();
  await courseCtrl.list({ user: { id_user: '20240140260', role: 'MAHASISWA' }, query: { semester: '5' } }, filteredCourseRes, () => {});
  assert.equal(filteredCourseRes.body.length, 1);
  assert.equal(filteredCourseRes.body[0].id_mk, 'TI501');

  let capturedKodeMks = null;
  const bcCtrl = new BroadcastController({
    models: {
      sequelize: {
        async query(sql, opts = {}) {
          if (sql.includes('v_krs_mahasiswa')) return mixedViewKrs;
          if (sql.includes('v_broadcast_lengkap')) {
            capturedKodeMks = opts.replacements?.kodeMks;
            return [
              {
                broadcastid: 77,
                kodemk: 'TI501',
                namamk: 'PAM',
                semester: '5',
                kelas: 'B',
                nidn: '0415088702',
                namadosen: 'Dosen PAM',
                dosen_username: 'dosen.pam',
                judul: 'Info PAM',
                isi_pesan: 'Jadwal tetap',
                kategori: 'JADWAL',
                created_at: new Date().toISOString(),
              },
            ];
          }
          return [];
        },
      },
      Mahasiswa: { async findOne() { return { nim: '20240140260', username: '20240140260' }; } },
      InfoBroadcast: {},
      Dosen: {},
      MataKuliah: {},
      Krs: {},
    },
  });
  const bcRes = createMockRes();
  await bcCtrl.list({ user: { id_user: '20240140260', role: 'MAHASISWA' }, query: {} }, bcRes, () => {});
  assert.equal(bcRes.statusCode, 200);
  assert.equal(bcRes.body.length, 1);
  assert.deepEqual(capturedKodeMks, ['MKWU1', 'TI301', 'TI501']);
  assert.equal(bcRes.body[0].kelas, 'B');
});

test('Periode Semester Berjalan (Ganjil/Genap): tolak MK semester Genap saat periode Ganjil pada Broadcast, Course, KRS, dan User SP', async () => {
  const prevTerm = process.env.ACTIVE_SEMESTER_TERM;
  process.env.ACTIVE_SEMESTER_TERM = 'GANJIL';
  try {
    // 1. CourseController.list Dosen menyaring hanya MK semester Ganjil
    const courseCtrl = new CourseController({
      models: {
        Dosen: { async findOne() { return { nidn: '0415088702', username: 'dosen.pam', namadosen: 'Dosen PAM' }; } },
        Mahasiswa: {},
        Krs: {},
        MataKuliah: {
          async findAll() {
            return [
              { kodemk: 'TI502', namamk: 'PAM', semester: '5', kelas: 'A', nidn: '0415088702', dosen: { username: 'dosen.pam', namadosen: 'Dosen PAM' } },
              { kodemk: 'TI402', namamk: 'Basis Data Genap', semester: '4', kelas: 'A', nidn: '0415088702', dosen: { username: 'dosen.pam', namadosen: 'Dosen PAM' } },
            ];
          },
        },
      },
    });
    const dosenListRes = createMockRes();
    await courseCtrl.list({ user: { id_user: 'dosen.pam', role: 'DOSEN' }, query: {} }, dosenListRes, () => {});
    assert.deepEqual(dosenListRes.body.map((c) => c.kode_mk), ['TI502']);

    // 2. BroadcastController.create menolak broadcast pada MK semester Genap
    const bcCtrl = new BroadcastController({
      models: {
        Dosen: { async findOne() { return { nidn: '0415088702', username: 'dosen.pam', namadosen: 'Dosen PAM' }; } },
        MataKuliah: {
          async findOne() {
            return { kodemk: 'TI402', namamk: 'Basis Data Genap', semester: '4', kelas: 'A', nidn: '0415088702' };
          },
        },
      },
    });
    let bcTermErr = null;
    await bcCtrl.create(
      {
        user: { id_user: 'dosen.pam', role: 'DOSEN' },
        body: { id_mk: 'TI402', kelas: 'A', kategori: 'JADWAL', judul: 'Info Genap', isi_pesan: 'Coba kirim' },
      },
      createMockRes(),
      (err) => { bcTermErr = err; }
    );
    assert.equal(bcTermErr.statusCode, 400);

    // 3. KrsController.create menolak pendaftaran KRS pada MK semester Genap
    const krsCtrl = new KrsController({
      models: {
        Mahasiswa: { async findOne() { return { nim: '20240140260', username: '20240140260', namamhs: 'Zain' }; } },
        MataKuliah: { async findByPk() { return { kodemk: 'TI402', namamk: 'Basis Data Genap', semester: '4' }; } },
      },
    });
    let krsTermErr = null;
    await krsCtrl.create(
      { user: { id_user: 'admin', role: 'ADMIN' }, body: { nim: '20240140260', id_mk: 'TI402', kelas: 'A' } },
      createMockRes(),
      (err) => { krsTermErr = err; }
    );
    assert.equal(krsTermErr.statusCode, 400);
  } finally {
    if (prevTerm === undefined) delete process.env.ACTIVE_SEMESTER_TERM;
    else process.env.ACTIVE_SEMESTER_TERM = prevTerm;
  }
});
