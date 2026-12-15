const fs = require('node:fs');
const path = require('node:path');

let firebaseAdmin = null;
try {
  firebaseAdmin = require('firebase-admin');
} catch (_err) {
  firebaseAdmin = null;
}

/**
 * Layanan Push Notification Firebase Cloud Messaging (SRS 4.3 & REQ-DSN-4).
 * Tetap menggunakan PostgreSQL untuk membaca daftar token perangkat mahasiswa (`mahasiswa.fcm_token`),
 * lalu mengirim notifikasi via Firebase Admin SDK bila credential Service Account tersedia.
 */
class ConsoleNotificationService {
  constructor({ logger = console, models = null } = {}) {
    this.logger = logger;
    this.models = models;
    this.dispatchedEvents = [];
    this._messaging = null;
    this._initialized = false;
  }

  _getMessaging() {
    if (this._initialized) return this._messaging;
    this._initialized = true;

    if (!firebaseAdmin) return null;
    if (firebaseAdmin.apps && firebaseAdmin.apps.length > 0) {
      this._messaging = firebaseAdmin.messaging();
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

    firebaseAdmin.initializeApp({
      credential: firebaseAdmin.credential.cert(serviceAccount),
    });
    this._messaging = firebaseAdmin.messaging();
    return this._messaging;
  }

  async _findEnrolledMahasiswaTokens(mkid) {
    if (!this.models?.Krs || !this.models?.User || !this.models?.Mahasiswa) return [];
    const krsRows = await this.models.Krs.findAll({
      where: { mkid: Number(mkid) },
      attributes: ['userid'],
    });
    const userIds = krsRows.map((row) => row.userid);
    if (userIds.length === 0) return [];

    const mhsRows = await this.models.Mahasiswa.findAll({
      where: { userid: userIds },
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
    const dataPayload = {
      id_pengumuman: String(broadcast.id_pengumuman),
      id_mk: String(broadcast.id_mk),
      kategori: String(broadcast.kategori),
      title,
      body,
    };

    const payload = {
      topic: `course_${broadcast.id_mk}`,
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
      const tokens = await this._findEnrolledMahasiswaTokens(broadcast.id_mk);
      if (tokens.length > 0) {
        const result = await messaging.sendEachForMulticast({
          tokens,
          notification: { title, body },
          data: dataPayload,
        });
        if (this.logger && typeof this.logger.info === 'function') {
          this.logger.info(`[FCM-Sent] multicast success=${result.successCount} failure=${result.failureCount}`);
        }
      } else {
        await messaging.send({
          topic: payload.topic,
          notification: { title, body },
          data: dataPayload,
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
