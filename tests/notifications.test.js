const test = require('node:test');
const assert = require('node:assert/strict');

const ConsoleNotificationService = require('../src/utils/ConsoleNotificationService');
const BroadcastController = require('../src/controllers/BroadcastController');
const RealtimeHub = require('../src/utils/realtimeHub');

test('REQ-DSN-4: Pembuatan broadcast melalui BroadcastController memanggil SP sp_kirim_broadcast & memicu FCM', async () => {
  const silentLogger = { info() {}, warn() {}, error() {} };
  const notificationService = new ConsoleNotificationService({ logger: silentLogger });
  notificationService._getMessaging = () => null;
  const calledSql = [];

  const controller = new BroadcastController({
    models: {
      sequelize: {
        async query(sql) {
          calledSql.push(sql);
          if (sql.includes('v_krs_mahasiswa')) return [{ kelas: 'A' }];
          if (sql.includes('SELECT broadcastid')) return [{ broadcastid: 42 }];
          if (sql.includes('v_broadcast_lengkap')) {
            return [
              {
                broadcastid: 42,
                kodemk: 'TI501',
                namamk: 'PAM',
                semester: '5',
                kelas: 'A',
                nidn: '0415088702',
                namadosen: 'Dosen PAM',
                dosen_username: 'dosen.pam',
                judul: 'Pindah ke Lab 302',
                isi_pesan: 'Kuliah dimulai jam 08:30 WIB.',
                kategori: 'RUANGAN',
                created_at: new Date().toISOString(),
                updated_at: null,
              },
            ];
          }
          return [];
        },
      },
      Dosen: {
        async findOne() {
          return { nidn: '0415088702', username: 'dosen.pam', namadosen: 'Dosen PAM' };
        },
      },
      MataKuliah: {
        async findOne() {
          return { kodemk: 'TI501', namamk: 'PAM', semester: '5', nidn: '0415088702' };
        },
      },
      InfoBroadcast: {
        async update() { return [1]; },
      },
    },
    notificationService,
  });

  const res = {
    statusCode: 200,
    body: null,
    status(c) { this.statusCode = c; return this; },
    json(p) { this.body = p; return this; },
  };

  await controller.create(
    {
      user: { id_user: 'dosen.pam', role: 'DOSEN' },
      body: { id_mk: 'TI501', kelas: 'A', kategori: 'RUANGAN', judul: 'Pindah ke Lab 302', isi_pesan: 'Kuliah dimulai jam 08:30 WIB.' },
    },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id_pengumuman, '42');
  assert.ok(calledSql.some((s) => s.includes('CALL sp_kirim_broadcast')));
  assert.equal(notificationService.dispatchedEvents.length, 1);
  assert.equal(notificationService.dispatchedEvents[0].topic, 'course_TI501_A');
  assert.equal(notificationService.dispatchedEvents[0].notification.title, '[RUANGAN] Pindah ke Lab 302');
});

test('BroadcastController.create menolak pilihan ALL (400) dan kelas di luar yang diampu Dosen (403)', async () => {
  const controller = new BroadcastController({
    models: {
      Dosen: {
        async findOne() {
          return { nidn: '0415088702', username: 'dosen.pam', namadosen: 'Dosen PAM' };
        },
      },
      MataKuliah: {
        async findOne() {
          return { kodemk: 'TI501', namamk: 'PAM', semester: '5', nidn: '0415088702' };
        },
      },
      Krs: {
        async findAll() {
          return [{ kelas: 'A' }, { kelas: 'F' }];
        },
      },
    },
  });

  let allErr = null;
  await controller.create(
    {
      user: { id_user: 'dosen.pam', role: 'DOSEN' },
      body: { id_mk: 'TI501', kelas: 'ALL', kategori: 'UMUM', judul: 'Judul', isi_pesan: 'Isi pesan' },
    },
    createMockResLite(),
    (e) => { allErr = e; }
  );
  assert.equal(allErr.statusCode, 400);

  let outsideClassErr = null;
  await controller.create(
    {
      user: { id_user: 'dosen.pam', role: 'DOSEN' },
      body: { id_mk: 'TI501', kelas: 'C', kategori: 'UMUM', judul: 'Judul', isi_pesan: 'Isi pesan' },
    },
    createMockResLite(),
    (e) => { outsideClassErr = e; }
  );
  assert.equal(outsideClassErr.statusCode, 403);
});

test('RealtimeHub mengirim event sync ke subscriber SSE dan membersihkan koneksi saat ditutup', () => {
  const hub = new RealtimeHub();
  const chunks = [];
  const listeners = {};
  const fakeReq = {
    on(event, cb) {
      listeners[event] = cb;
    },
  };
  const fakeRes = {
    writeHead() {},
    write(chunk) { chunks.push(chunk); },
  };

  hub.subscribe(fakeReq, fakeRes);
  assert.equal(hub.listenerCount('sync'), 1);
  assert.ok(chunks.some((c) => c.includes('event: connected')));

  hub.publish('broadcast_created', { id_pengumuman: '42' });
  assert.equal(hub.listenerCount('sync'), 1);
  assert.ok(chunks.some((c) => c.includes('event: sync') && c.includes('"type":"broadcast_created"')));

  listeners.close();
  assert.equal(hub.listenerCount('sync'), 0);
});

test('BroadcastController.toggleReaction: menyimpan reaksi in-memory & memancarkan SSE sync', async () => {
  const published = [];
  const controller = new BroadcastController({
    models: {},
    realtimeHub: {
      publish(type, meta) {
        published.push({ type, meta });
      },
    },
  });

  const makeRes = () => ({ statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } });

  const r1 = makeRes();
  await controller.toggleReaction({ user: { id_user: 'bagas.ft24', role: 'MAHASISWA' }, params: { id: '3' }, body: { emoji: '👍' } }, r1, () => {});
  assert.equal(r1.body.reaction, '👍');
  assert.deepEqual(r1.body.reactions_by_user, { 'bagas.ft24': '👍' });
  assert.equal(published.length, 1);

  const r2 = makeRes();
  await controller.toggleReaction({ user: { id_user: 'bagas.ft24', role: 'MAHASISWA' }, params: { id: '3' }, body: { emoji: '👍' } }, r2, () => {});
  assert.equal(r2.body.reaction, null);
  assert.deepEqual(r2.body.reactions_by_user, {});
});

test('ConsoleNotificationService memisahkan topik FCM per kelas agar tidak bocor lintas kelas', async () => {
  const silentLogger = { info() {}, warn() {}, error() {} };
  const service = new ConsoleNotificationService({ logger: silentLogger });
  service._getMessaging = () => null;

  const classAPayload = await service.sendCourseBroadcastNotification({
    id_pengumuman: '9',
    id_mk: 'TI501',
    kelas: 'A',
    kategori: 'JADWAL',
    judul: 'Kelas A',
    isi_pesan: 'Info kelas A',
  });
  const allClassPayload = await service.sendCourseBroadcastNotification({
    id_pengumuman: '10',
    id_mk: 'TI501',
    kelas: 'ALL',
    kategori: 'UMUM',
    judul: 'Semua Kelas',
    isi_pesan: 'Info semua kelas',
  });

  assert.equal(classAPayload.topic, 'course_TI501_A');
  assert.equal(allClassPayload.topic, 'course_TI501');
});

test('BroadcastController.toggleReaction menolak broadcast tidak ditemukan (404) & mahasiswa luar kelas (403)', async () => {
  const controller = new BroadcastController({
    models: {
      InfoBroadcast: {
        async findByPk(id) {
          if (id === '999') return null;
          return { broadcastid: 5, kodemk: 'TI501', kelas: 'A' };
        },
      },
      Mahasiswa: {
        async findOne() {
          return { nim: '20240140103', username: 'bagas.ft24' };
        },
      },
      Krs: {
        async findAll() {
          return [{ kodemk: 'TI501', kelas: 'B' }];
        },
      },
    },
  });

  let notFoundErr = null;
  await controller.toggleReaction(
    { user: { id_user: 'bagas.ft24', role: 'MAHASISWA' }, params: { id: '999' }, body: { emoji: '👍' } },
    createMockResLite(),
    (e) => { notFoundErr = e; }
  );
  assert.equal(notFoundErr.statusCode, 404);

  let wrongClassErr = null;
  await controller.toggleReaction(
    { user: { id_user: 'bagas.ft24', role: 'MAHASISWA' }, params: { id: '5' }, body: { emoji: '👍' } },
    createMockResLite(),
    (e) => { wrongClassErr = e; }
  );
  assert.equal(wrongClassErr.statusCode, 403);
});

function createMockResLite() {
  return { statusCode: 200, body: null, status(c) { this.statusCode = c; return this; }, json(p) { this.body = p; return this; } };
}
