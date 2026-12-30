const test = require('node:test');
const assert = require('node:assert/strict');

const { toApiRole, toDbStatus, toUserDto, toCourseDto, toBroadcastDto } = require('../src/utils/dtoMapper');
const { isSemesterInActiveTerm, assertSemesterInActiveTerm } = require('../src/utils/srsRules');
const {
  isValidEmail,
  isValidFullName,
  isValidNomorInduk,
  isStrongPassword,
  assertValidRole,
  assertValidPassword,
  assertUserFieldConstraints,
  assertValidSemester,
  assertValidBroadcastPayload,
  normalizePagination,
} = require('../src/utils/srsValidators');

test('DTO Mapper: konversi status 7 tabel PostgreSQL (PK Natural) <-> JSON DTO Android', () => {
  assert.equal(toApiRole('admin'), 'ADMIN');
  assert.equal(toApiRole('dosen'), 'DOSEN');
  assert.equal(toApiRole('mhs'), 'MAHASISWA');
  assert.equal(toDbStatus('MAHASISWA'), 'mhs');

  const user = toUserDto({
    username: '20240140260',
    status: 'mhs',
    is_active: true,
    mahasiswaProfile: {
      nim: '20240140260',
      namamhs: 'Dev Alldino Zain',
      email: 'dev.alldino.ft24@mail.umy.ac.id',
    },
  });
  assert.equal(user.id_user, '20240140260');
  assert.equal(user.nomor_induk, '20240140260');
  assert.equal(user.role, 'MAHASISWA');
  assert.equal(user.nama_lengkap, 'Dev Alldino Zain');

  const course = toCourseDto({
    kodemk: 'TI501',
    namamk: 'PAM',
    semester: '5',
    nidn: '0415088702',
    dosen: { username: 'dosen.pam', namadosen: 'Dosen PAM' },
  }, 'A');
  assert.equal(course.id_mk, 'TI501');
  assert.equal(course.kelas, 'A');
  assert.equal(course.semester, '5');
  assert.equal(course.id_dosen, 'dosen.pam');

  const bc = toBroadcastDto({
    broadcastid: 3,
    kodemk: 'TI501',
    nidn: '0415088702',
    judul: 'Info',
    isi_pesan: 'Isi',
    kategori: 'UMUM',
    created_at: 'now',
    dosen: { username: 'dosen.pam', namadosen: 'Dosen A' },
    mataKuliah: { kodemk: 'TI501', namamk: 'PAM', semester: '5' },
  });
  assert.equal(bc.id_pengumuman, '3');
  assert.equal(bc.id_mk, 'TI501');
  assert.equal(bc.id_dosen, 'dosen.pam');
  assert.equal(bc.updated_at, null);
});

test('SRS Validators: validasi email UMY, role, semester 1-14, panjang kolom SQL 7 tabel, dan pagination maks 20', () => {
  assert.equal(isValidEmail('dev.alldino.ft24@mail.umy.ac.id'), true);
  assert.equal(isValidEmail('bukan-email'), false);
  assert.equal(isValidEmail('user@localhost'), false);
  assert.equal(isValidEmail('user@umy.c'), false);

  assert.throws(() => assertValidRole('SUPERADMIN'), (err) => err.statusCode === 400);
  assert.throws(
    () =>
      assertUserFieldConstraints('MAHASISWA', {
        nomor_induk: '20240140260',
        nama_lengkap: 'Mahasiswa',
        email: 'bukanumy@gmail.com',
      }),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () =>
      assertUserFieldConstraints('DOSEN', {
        nomor_induk: '0415088702',
        nama_lengkap: 'Dosen',
        email: 'dosen@gmail.com',
      }),
    (err) => err.statusCode === 400
  );
  const okAdmin = assertUserFieldConstraints('ADMIN', {
    nomor_induk: '3404010101900001',
    nama_lengkap: 'Admin Kampus',
    email: 'Admin@UMY.ac.id',
  });
  assert.equal(okAdmin.email, 'admin@umy.ac.id');

  const okMhs = assertUserFieldConstraints('MAHASISWA', {
    nomor_induk: '20240140260',
    nama_lengkap: 'Dev Alldino Zain',
    email: 'dev.alldino.ft24@mail.umy.ac.id',
  });
  assert.equal(okMhs.email, 'dev.alldino.ft24@mail.umy.ac.id');

  assert.equal(isValidFullName('Dr. Hendra Wijaya, M.Kom.'), true);
  assert.equal(isValidFullName('Budi 123'), false);
  assert.equal(isValidFullName('Rizky99'), false);
  assert.equal(isValidFullName('Rizky@Pratama'), false);
  assert.equal(isValidNomorInduk('MAHASISWA', '20240140260'), true);
  assert.equal(isValidNomorInduk('MAHASISWA', '2024abc0260'), false);
  assert.equal(isValidNomorInduk('MAHASISWA', '2024014'), false);
  assert.equal(isValidNomorInduk('DOSEN', '0518048501'), true);
  assert.equal(isValidNomorInduk('ADMIN', '3404071505880001'), true);

  assert.throws(
    () =>
      assertUserFieldConstraints('MAHASISWA', {
        nomor_induk: '20240140260',
        nama_lengkap: 'Rizky 123',
        email: 'rizky.ft24@mail.umy.ac.id',
      }),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () =>
      assertUserFieldConstraints('MAHASISWA', {
        nomor_induk: '2024ABC0260',
        nama_lengkap: 'Rizky Pratama',
        email: 'rizky.ft24@mail.umy.ac.id',
      }),
    (err) => err.statusCode === 400
  );

  assert.equal(assertValidSemester('5'), '5');
  assert.equal(assertValidSemester('14'), '14');
  assert.throws(() => assertValidSemester('15'), (err) => err.statusCode === 400);

  assert.equal(isStrongPassword('Admin12345678'), true);
  assert.equal(isStrongPassword('password123'), false);
  assert.equal(isStrongPassword('PASSWORD123'), false);
  assert.equal(isStrongPassword('Password'), false);
  assert.equal(isStrongPassword('Pass123'), false);
  assert.throws(() => assertValidPassword('lemah123'), (err) => err.statusCode === 400);

  assert.throws(
    () => assertValidBroadcastPayload({ judul: 'A'.repeat(101), isi_pesan: 'OK', kategori: 'JADWAL' }),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () => assertValidBroadcastPayload({ judul: 'OK', isi_pesan: 'B'.repeat(1001), kategori: 'TUGAS' }),
    (err) => err.statusCode === 400
  );

  assert.deepEqual(normalizePagination({ page: 1, limit: 99 }), { page: 1, limit: 20, offset: 0 });
  assert.deepEqual(normalizePagination({ page: 3, limit: 10 }), { page: 3, limit: 10, offset: 20 });

  assert.equal(isSemesterInActiveTerm('5', 'GANJIL'), true);
  assert.equal(isSemesterInActiveTerm('4', 'GANJIL'), false);
  assert.equal(isSemesterInActiveTerm('4', 'GENAP'), true);
  assert.equal(isSemesterInActiveTerm('5', 'GENAP'), false);
  assert.equal(isSemesterInActiveTerm('4', 'ALL'), true);
  assert.throws(
    () => assertSemesterInActiveTerm('4', { term: 'GANJIL', academicYear: '2026/2027', label: '2026/2027 Ganjil' }),
    (err) => err.statusCode === 400
  );
});
