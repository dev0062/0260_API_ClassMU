const fs = require('node:fs');
const path = require('node:path');

let firebaseAppApi = null;
let firebaseMessagingApi = null;
try {
  firebaseAppApi = require('firebase-admin/app');
  firebaseMessagingApi = require('firebase-admin/messaging');
} catch (_err) {
  firebaseAppApi = null;
  firebaseMessagingApi = null;
}

/**
 * Layanan Push Notification Firebase Cloud Messaging (SRS 4.3 & REQ-DSN-4).
 * Tetap menggunakan PostgreSQL untuk membaca daftar token perangkat mahasiswa (`mahasiswa.fcm_token`),
 * lalu mengirim notifikasi via Firebase Admin SDK v13 bila credential Service Account tersedia.
 */
class ConsoleNotificationService {
  constructor({ logger = console, models = null } = {}) {
    this.logger = logger;
    this.models = models;
    this.dispatchedEvents = [];
    this._messaging = null;
  }

  _getMessaging() {
    if (this._messaging) return this._messaging;
    if (!firebaseAppApi || !firebaseMessagingApi) return null;

    if (firebaseAppApi.getApps().length > 0) {
      this._messaging = firebaseMessagingApi.getMessaging();
      return this._messaging;
    }

    let serviceAccount = null;
    if (process.env.FIREBASE_SERVICE_ACCOUNT_JSON) {
      try {
        serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT_JSON);
      } catch (_err) {
        serviceAccount = null;
      }
    } else {
      const candidatePath = process.env.FIREBASE_SERVICE_ACCOUNT_PATH
        ? path.resolve(process.cwd(), process.env.FIREBASE_SERVICE_ACCOUNT_PATH)
        : path.resolve(process.cwd(), 'firebase-service-account.json');
      if (fs.existsSync(candidatePath)) {
        try {
          serviceAccount = JSON.parse(fs.readFileSync(candidatePath, 'utf8'));
        } catch (_err) {
          serviceAccount = null;
        }
      }
    }

    if (!serviceAccount) return null;

    firebaseAppApi.initializeApp({
      credential: firebaseAppApi.cert(serviceAccount),
    });
    this._messaging = firebaseMessagingApi.getMessaging();
    return this._messaging;
  }

  async _findEnrolledMahasiswaTokens(kodemk, targetKelas = 'ALL') {
    if (!this.models?.Krs || !this.models?.Mahasiswa) return [];
    const cleanKelas = String(targetKelas || 'ALL').trim().toUpperCase();
    const where = { kodemk: String(kodemk) };
    if (cleanKelas && cleanKelas !== 'ALL') {
      where.kelas = cleanKelas;
    }
    const krsRows = await this.models.Krs.findAll({
      where,
      attributes: ['nim'],
    });
    const nims = krsRows.map((row) => row.nim).filter(Boolean);
    if (nims.length === 0) return [];

    const mhsRows = await this.models.Mahasiswa.findAll({
      where: { nim: nims },
      attributes: ['fcm_token'],
    });
    return [...new Set(
      mhsRows
        .map((row) => row.fcm_token)
        .filter((token) => typeof token === 'string' && token.trim().length > 0)
    )];
  }

  async sendCourseBroadcastNotification(broadcast) {
    const title = `[${broadcast.kategori}] ${broadcast.judul}`;
    const body = String(broadcast.isi_pesan || '').slice(0, 140);
    const cleanKelas = String(broadcast.kelas || 'ALL').trim().toUpperCase() || 'ALL';
    const topic = cleanKelas === 'ALL'
      ? `course_${broadcast.id_mk}`
      : `course_${broadcast.id_mk}_${cleanKelas}`;

    const dataPayload = {
      id_pengumuman: String(broadcast.id_pengumuman),
      id_mk: String(broadcast.id_mk),
      kelas: cleanKelas,
      kategori: String(broadcast.kategori),
      title,
      body,
    };

    const payload = {
      topic,
      notification: { title, body },
      data: dataPayload,
      dispatched_at: new Date().toISOString(),
    };

    this.dispatchedEvents.push(payload);
    if (this.logger && typeof this.logger.info === 'function') {
      this.logger.info(`[FCM-Dispatch] topic=${payload.topic} title="${title}"`);
    }

    const messaging = this._getMessaging();
    if (!messaging) return payload;

    try {
      const tokens = await this._findEnrolledMahasiswaTokens(broadcast.id_mk, broadcast.kelas);
      if (tokens.length > 0) {
        const result = await messaging.sendEachForMulticast({
          tokens,
          notification: { title, body },
          data: dataPayload,
          android: {
            priority: 'high',
            notification: {
              channelId: 'classmu_broadcast_channel',
              priority: 'high',
            },
          },
        });
        if (this.logger && typeof this.logger.info === 'function') {
          this.logger.info(`[FCM-Sent] multicast success=${result.successCount} failure=${result.failureCount}`);
        }
      } else {
        await messaging.send({
          topic: payload.topic,
          notification: { title, body },
          data: dataPayload,
          android: {
            priority: 'high',
            notification: {
              channelId: 'classmu_broadcast_channel',
              priority: 'high',
            },
          },
        });
        if (this.logger && typeof this.logger.info === 'function') {
          this.logger.info(`[FCM-Sent] topic=${payload.topic}`);
        }
      }
    } catch (err) {
      if (this.logger && typeof this.logger.error === 'function') {
        this.logger.error('[FCM-Error]', err.message);
      }
    }

    return payload;
  }
}

module.exports = ConsoleNotificationService;
