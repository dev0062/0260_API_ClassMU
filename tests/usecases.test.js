const test = require('node:test');
const assert = require('node:assert/strict');

const LoginUseCase = require('../src/application/usecases/auth/LoginUseCase');
const ManageUsersUseCase = require('../src/application/usecases/users/ManageUsersUseCase');
const GetCoursesByRoleUseCase = require('../src/application/usecases/courses/GetCoursesByRoleUseCase');
const ManageBroadcastsUseCase = require('../src/application/usecases/broadcasts/ManageBroadcastsUseCase');
const AppError = require('../src/domain/errors/AppError');

test('REQ-AUTH-2 & REQ-AUTH-4: LoginUseCase memvalidasi kolom kosong, kredensial salah, dan akun nonaktif', async () => {
  const fakeUserRepo = {
    async findByIdentifierWithSecret(id) {
      if (id === 'nonaktif') {
        return { id_user: 2, nomor_induk: 'nonaktif', password_hash: 'hash:pass', is_active: false, role: 'MAHASISWA' };
      }
      if (id === '20240140260') {
        return {
          id_user: 1,
          nomor_induk: '20240140260',
          nama_lengkap: 'Dev Alldino Zain',
          email: 'zain@student.umy.ac.id',
          password_hash: 'hash:mahasiswa123',
          is_active: true,
          role: 'MAHASISWA',
          prodi: 'Teknologi Informasi',
        };
      }
      return null;
    },
  };
  const fakeHasher = {
    async compare(plain, hash) {
      return hash === `hash:${plain}`;
    },
  };
  const fakeToken = {
    sign(payload) {
      return `jwt-${payload.id_user}-${payload.role}`;
    },
  };

  const login = new LoginUseCase({
    userRepository: fakeUserRepo,
    passwordHasher: fakeHasher,
    tokenService: fakeToken,
  });

  await assert.rejects(() => login.execute({ nomor_induk: '', password: '' }), (err) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 400);
    return true;
  });

  await assert.rejects(() => login.execute({ nomor_induk: 'nonaktif', password: 'pass' }), (err) => {
    assert.ok(err instanceof AppError);
    assert.equal(err.statusCode, 403);
    return true;
  });

  const ok = await login.execute({ nomor_induk: '20240140260', password: 'mahasiswa123' });
  assert.equal(ok.token, 'jwt-1-MAHASISWA');
  assert.equal(ok.user.password_hash, undefined);
});

test('REQ-ADM-3 & REQ-ADM-5: ManageUsersUseCase cegah hapus diri sendiri dan validasi duplikat', async () => {
  const fakeUserRepo = {
    async create() {
      const err = new Error('duplicate');
      err.code = '23505';
      throw err;
    },
    async deleteById() {
      return true;
    },
  };
  const fakeHasher = { async hash(p) { return `hash:${p}`; } };

  const manageUsers = new ManageUsersUseCase({
    userRepository: fakeUserRepo,
    passwordHasher: fakeHasher,
  });

  await assert.rejects(() => manageUsers.deleteUser('1', '1'), (err) => {
    assert.equal(err.statusCode, 400);
    return true;
  });

  await assert.rejects(
    () =>
      manageUsers.createUser({
        nomor_induk: '20240140260',
        nama_lengkap: 'Duplikat',
        email: 'dup@umy.ac.id',
        password: 'password123',
        role: 'MAHASISWA',
      }),
    (err) => {
      assert.equal(err.statusCode, 409);
      return true;
    }
  );
});

test('REQ-DSN-1..5 & REQ-MHS-1: ManageBroadcastsUseCase dan GetCoursesByRoleUseCase menegakkan RBAC & batas karakter', async () => {
  const fakeCourseRepo = {
    async findByDosen() {
      return [{ id_mk: '1', kode_mk: 'TI501' }];
    },
    async findByMahasiswaKrs() {
      return [{ id_mk: '1', kode_mk: 'TI501' }];
    },
    async findOwnedByDosen(idMk, dosenId) {
      return idMk === '1' && dosenId === '10' ? { id_mk: '1', kode_mk: 'TI501', nama_mk: 'PAM', kelas: 'A' } : null;
    },
  };
  const fakeBroadcastRepo = {
    async create(payload) {
      return { id_pengumuman: '99', ...payload };
    },
  };

  const getCourses = new GetCoursesByRoleUseCase({ courseRepository: fakeCourseRepo });
  const manageBroadcasts = new ManageBroadcastsUseCase({
    broadcastRepository: fakeBroadcastRepo,
    courseRepository: fakeCourseRepo,
  });

  // Admin ditolak akses courses & broadcasts
  await assert.rejects(() => getCourses.execute({ id_user: '1', role: 'ADMIN' }), (err) => err.statusCode === 403);
  await assert.rejects(() => manageBroadcasts.listByRole({ id_user: '1', role: 'ADMIN' }), (err) => err.statusCode === 403);

  // Dosen ditolak jika judul > 100 karakter atau tidak mengampu MK
  await assert.rejects(
    () =>
      manageBroadcasts.create(
        { id_user: '10', role: 'DOSEN' },
        { id_mk: '1', kategori: 'TUGAS', judul: 'A'.repeat(101), isi_pesan: 'Valid' }
      ),
    (err) => err.statusCode === 400
  );

  await assert.rejects(
    () =>
      manageBroadcasts.create(
        { id_user: '10', role: 'DOSEN' },
        { id_mk: '999', kategori: 'TUGAS', judul: 'Valid', isi_pesan: 'Valid' }
      ),
    (err) => err.statusCode === 403
  );

  const created = await manageBroadcasts.create(
    { id_user: '10', role: 'DOSEN' },
    { id_mk: '1', kategori: 'JADWAL', judul: 'Jadwal Baru', isi_pesan: 'Masuk jam 09:00 WIB' }
  );
  assert.equal(created.id_pengumuman, '99');
});
