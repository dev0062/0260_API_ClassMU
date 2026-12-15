const test = require('node:test');
const assert = require('node:assert/strict');

const { toApiRole, toDbStatus, toUserDto, toCourseDto, toBroadcastDto } = require('../src/utils/dtoMapper');
const {
  isValidEmail,
  assertValidRole,
  assertUserFieldConstraints,
  assertValidBroadcastPayload,
  normalizePagination,
} = require('../src/utils/srsValidators');

test('DTO Mapper: konversi status 7 tabel PostgreSQL <-> JSON DTO Android', () => {
  assert.equal(toApiRole('admin'), 'ADMIN');
  assert.equal(toApiRole('dosen'), 'DOSEN');
  assert.equal(toApiRole('mhs'), 'MAHASISWA');
  assert.equal(toDbStatus('MAHASISWA'), 'mhs');

  const user = toUserDto({
    userid: 7,
    username: '20240140260',
    status: 'mhs',
    mahasiswaProfile: {
      nim: '20240140260',
      namamhs: 'Dev Alldino Zain',
      email: 'zain@student.umy.ac.id',
    },
  });
  assert.equal(user.id_user, '7');
  assert.equal(user.role, 'MAHASISWA');
  assert.equal(user.nama_lengkap, 'Dev Alldino Zain');

  const course = toCourseDto({
    mkid: 10,
    kodemk: 'TI501',
    namamk: 'PAM',
    kelas: 'A',
    userid: 2,
  }, 'Ganjil 2026');
  assert.equal(course.id_mk, '10');
  assert.equal(course.id_dosen, '2');
  assert.equal(course.semester, 'Ganjil 2026');

  const bc = toBroadcastDto({
    broadcastid: 3,
    mkid: 10,
    judul: 'Info',
    isi_pesan: 'Isi',
    kategori: 'UMUM',
    created_at: 'now',
    dosen: { userid: 2, namadosen: 'Dosen A' },
  });
  assert.equal(bc.id_pengumuman, '3');
  assert.equal(bc.id_dosen, '2');
  assert.equal(bc.updated_at, null);
});

test('SRS Validators: validasi email, role, panjang kolom SQL 7 tabel, payload broadcast, dan pagination maks 20', () => {
  assert.equal(isValidEmail('zain@student.umy.ac.id'), true);
  assert.equal(isValidEmail('bukan-email'), false);
  assert.equal(isValidEmail('user@localhost'), false);
  assert.equal(isValidEmail('user@umy.c'), false);

  assert.throws(() => assertValidRole('SUPERADMIN'), (err) => err.statusCode === 400);
  assert.throws(
    () =>
      assertUserFieldConstraints('MAHASISWA', {
        nomor_induk: '1'.repeat(21),
        nama_lengkap: 'Mahasiswa',
        email: 'mhs@umy.ac.id',
      }),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () =>
      assertUserFieldConstraints('DOSEN', {
        nomor_induk: '0415088702',
        nama_lengkap: 'D'.repeat(51),
        email: 'dosen@umy.ac.id',
      }),
    (err) => err.statusCode === 400
  );
  const okAdmin = assertUserFieldConstraints('ADMIN', {
    nomor_induk: 'adm01',
    nama_lengkap: 'Admin Kampus',
    email: 'Admin@UMY.ac.id',
  });
  assert.equal(okAdmin.email, 'admin@umy.ac.id');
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
});
