const test = require('node:test');
const assert = require('node:assert/strict');

const { toPublicUser } = require('../src/domain/entities/UserEntity');
const { toCourseEntity } = require('../src/domain/entities/CourseEntity');
const { toBroadcastEntity } = require('../src/domain/entities/BroadcastEntity');
const {
  isValidEmail,
  assertValidRole,
  assertValidBroadcastPayload,
  normalizePagination,
} = require('../src/domain/validators/srsValidators');

test('Domain Entities: toPublicUser menghapus password_hash dan menormalkan ID ke string', () => {
  const user = toPublicUser({
    id_user: 7,
    nomor_induk: '20240140260',
    nama_lengkap: 'Dev Alldino Zain',
    email: 'zain@student.umy.ac.id',
    password_hash: 'secret-bcrypt-hash',
    role: 'MAHASISWA',
    prodi: 'Teknologi Informasi',
    is_active: true,
    created_at: '2026-12-11',
    updated_at: '2026-12-11',
  });

  assert.equal(user.id_user, '7');
  assert.equal(user.password_hash, undefined);

  const course = toCourseEntity({
    id_mk: 10, kode_mk: 'TI501', nama_mk: 'PAM', kelas: 'A', jadwal: 'Senin', ruang: 'Lab', id_dosen: 2,
  });
  assert.equal(course.id_mk, '10');
  assert.equal(course.id_dosen, '2');

  const bc = toBroadcastEntity({
    id_pengumuman: 3, id_mk: 10, id_dosen: 2, judul: 'Info', isi_pesan: 'Isi', kategori: 'UMUM', created_at: 'now',
  });
  assert.equal(bc.id_pengumuman, '3');
  assert.equal(bc.updated_at, null);
});

test('SRS Validators: validasi email, role, payload broadcast, dan batas pagination maks 20 (SRS 5.1)', () => {
  assert.equal(isValidEmail('zain@student.umy.ac.id'), true);
  assert.equal(isValidEmail('bukan-email'), false);
  assert.equal(isValidEmail('user@localhost'), false);

  assert.throws(() => assertValidRole('SUPERADMIN'), (err) => err.statusCode === 400);
  assert.throws(
    () => assertValidBroadcastPayload({ judul: 'A'.repeat(101), isi_pesan: 'OK', kategori: 'JADWAL' }),
    (err) => err.statusCode === 400
  );
  assert.throws(
    () => assertValidBroadcastPayload({ judul: 'OK', isi_pesan: 'B'.repeat(1001), kategori: 'TUGAS' }),
    (err) => err.statusCode === 400
  );

  // SRS 5.1: maksimal 20 pesan per halaman
  assert.deepEqual(normalizePagination({ page: 1, limit: 99 }), { page: 1, limit: 20, offset: 0 });
  assert.deepEqual(normalizePagination({ page: 3, limit: 10 }), { page: 3, limit: 10, offset: 20 });
});
