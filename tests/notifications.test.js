const test = require('node:test');
const assert = require('node:assert/strict');

const ConsoleNotificationService = require('../src/utils/ConsoleNotificationService');
const BroadcastController = require('../src/controllers/BroadcastController');
const RealtimeHub = require('../src/utils/realtimeHub');

test('REQ-DSN-4: Pembuatan broadcast melalui BroadcastController memicu notifikasi topik mata kuliah', async () => {
  const silentLogger = { info() {}, warn() {}, error() {} };
  const notificationService = new ConsoleNotificationService({ logger: silentLogger });
  notificationService._getMessaging = () => null;

  const controller = new BroadcastController({
    models: {
      Dosen: {
        async findOne() {
          return {
            dosenid: 2,
            userid: 2,
            namadosen: 'Dosen PAM',
            get: () => ({ dosenid: 2, userid: 2, namadosen: 'Dosen PAM' }),
          };
        },
      },
      MataKuliah: {
        async findOne() {
          return {
            mkid: 5,
            kodemk: 'TI501',
            namamk: 'PAM',
            kelas: 'A',
            userid: 2,
            get: () => ({ mkid: 5, kodemk: 'TI501', namamk: 'PAM', kelas: 'A', userid: 2 }),
          };
        },
      },
      InfoBroadcast: {
        async create(payload) {
          return { get: () => ({ broadcastid: 42, ...payload }) };
        },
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
      user: { id_user: '2', role: 'DOSEN' },
      body: { id_mk: '5', kategori: 'RUANGAN', judul: 'Pindah ke Lab 302', isi_pesan: 'Kuliah dimulai jam 08:30 WIB.' },
    },
    res,
    () => {}
  );

  assert.equal(res.statusCode, 201);
  assert.equal(res.body.id_pengumuman, '42');
  assert.equal(notificationService.dispatchedEvents.length, 1);
  assert.equal(notificationService.dispatchedEvents[0].topic, 'course_5');
  assert.equal(notificationService.dispatchedEvents[0].notification.title, '[RUANGAN] Pindah ke Lab 302');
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

  hub.publish('reaction', { id_pengumuman: '42' });
  assert.equal(hub.listenerCount('sync'), 1);
  assert.ok(chunks.some((c) => c.includes('event: sync') && c.includes('"type":"reaction"')));

  listeners.close();
  assert.equal(hub.listenerCount('sync'), 0);
});
