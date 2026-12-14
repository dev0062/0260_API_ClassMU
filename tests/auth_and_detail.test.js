const test = require('node:test');
const assert = require('node:assert/strict');

const GetCurrentProfileUseCase = require('../src/application/usecases/auth/GetCurrentProfileUseCase');
const UpdateFcmTokenUseCase = require('../src/application/usecases/auth/UpdateFcmTokenUseCase');
const ManageBroadcastsUseCase = require('../src/application/usecases/broadcasts/ManageBroadcastsUseCase');
const { toBroadcastEntity } = require('../src/domain/entities/BroadcastEntity');

test('REQ-AUTH-3 & REQ-AUTH-4: GetCurrentProfileUseCase memvalidasi akun aktif dan menolak akun nonaktif', async () => {
  const repo = {
    async findById(id) {
      if (id === '1') return { id_user: '1', role: 'MAHASISWA', is_active: true };
      if (id === '2') return { id_user: '2', role: 'MAHASISWA', is_active: false };
      return null;
    },
  };
  const useCase = new GetCurrentProfileUseCase({ userRepository: repo });

  const active = await useCase.execute({ id_user: '1' });
  assert.equal(active.id_user, '1');

  await assert.rejects(() => useCase.execute({ id_user: '2' }), (err) => err.statusCode === 403);
  await assert.rejects(() => useCase.execute({ id_user: '99' }), (err) => err.statusCode === 404);
});

test('REQ-DSN-4 & SRS 4.3: UpdateFcmTokenUseCase memvalidasi token FCM tidak kosong sebelum menyimpan', async () => {
  let saved = null;
  const repo = {
    async updateFcmToken(id, token) {
      saved = { id, token };
      return true;
    },
  };
  const useCase = new UpdateFcmTokenUseCase({ userRepository: repo });

  await assert.rejects(() => useCase.execute({ id_user: '1' }, { fcm_token: '   ' }), (err) => err.statusCode === 400);

  const res = await useCase.execute({ id_user: '1' }, { fcm_token: 'fcm-device-token-abc' });
  assert.deepEqual(saved, { id: '1', token: 'fcm-device-token-abc' });
  assert.match(res.message, /berhasil/);
});

test('REQ-MHS-2 & REQ-MHS-4: ManageBroadcastsUseCase.getDetail dan BroadcastEntity menyertakan status baca', async () => {
  const mapped = toBroadcastEntity({
    id_pengumuman: 12,
    id_mk: 3,
    id_dosen: 5,
    judul: 'Detail Info',
    isi_pesan: 'Isi lengkap pengumuman',
    kategori: 'UMUM',
    created_at: '2026-12-14',
    is_read: true,
    read_at: '2026-12-14T09:00:00Z',
  });
  assert.equal(mapped.is_read, true);
  assert.equal(mapped.read_at, '2026-12-14T09:00:00Z');

  const useCase = new ManageBroadcastsUseCase({
    broadcastRepository: {
      async findByIdForRole(id, actor) {
        return id === '12' && actor.role === 'MAHASISWA' ? mapped : null;
      },
    },
    courseRepository: {},
  });

  await assert.rejects(() => useCase.getDetail({ id_user: '1', role: 'ADMIN' }, '12'), (err) => err.statusCode === 403);
  await assert.rejects(() => useCase.getDetail({ id_user: '1', role: 'MAHASISWA' }, '999'), (err) => err.statusCode === 404);

  const detail = await useCase.getDetail({ id_user: '1', role: 'MAHASISWA' }, '12');
  assert.equal(detail.id_pengumuman, '12');
});
