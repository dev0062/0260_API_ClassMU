const test = require('node:test');
const assert = require('node:assert/strict');

const ConsoleNotificationService = require('../src/infrastructure/notifications/ConsoleNotificationService');
const ManageBroadcastsUseCase = require('../src/application/usecases/broadcasts/ManageBroadcastsUseCase');

test('REQ-DSN-4: Pembuatan broadcast otomatis memicu pengiriman notifikasi topik mata kuliah', async () => {
  const silentLogger = { info() {} };
  const notificationService = new ConsoleNotificationService({ logger: silentLogger });

  const useCase = new ManageBroadcastsUseCase({
    courseRepository: {
      async findOwnedByDosen() {
        return { id_mk: 5, kode_mk: 'TI501', nama_mk: 'PAM', kelas: 'A' };
      },
    },
    broadcastRepository: {
      async create(payload) {
        return { id_pengumuman: '42', ...payload };
      },
    },
    notificationService,
  });

  const created = await useCase.create(
    { id_user: '2', role: 'DOSEN' },
    { id_mk: '5', kategori: 'RUANGAN', judul: 'Pindah ke Lab 302', isi_pesan: 'Kuliah dimulai jam 08:30 WIB.' }
  );

  assert.equal(created.id_pengumuman, '42');
  assert.equal(notificationService.dispatchedEvents.length, 1);
  assert.equal(notificationService.dispatchedEvents[0].topic, 'course_5');
  assert.equal(notificationService.dispatchedEvents[0].notification.title, '[RUANGAN] Pindah ke Lab 302');
});
