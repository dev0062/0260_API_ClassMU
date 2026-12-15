/**
 * Adapter Infrastructure Push Notification (abstraksi Firebase Cloud Messaging - SRS 4.3 & REQ-DSN-4).
 * Mengirimkan payload topik per mata kuliah (topic: `course_<id_mk>`) dan siap dihubungkan ke Firebase Admin SDK.
 */
class ConsoleNotificationService {
  constructor({ logger = console } = {}) {
    this.logger = logger;
    this.dispatchedEvents = [];
  }

  async sendCourseBroadcastNotification(broadcast) {
    const payload = {
      topic: `course_${broadcast.id_mk}`,
      notification: {
        title: `[${broadcast.kategori}] ${broadcast.judul}`,
        body: broadcast.isi_pesan.slice(0, 140),
      },
      data: {
        id_pengumuman: String(broadcast.id_pengumuman),
        id_mk: String(broadcast.id_mk),
        kategori: broadcast.kategori,
      },
      dispatched_at: new Date().toISOString(),
    };

    this.dispatchedEvents.push(payload);
    if (this.logger && typeof this.logger.info === 'function') {
      this.logger.info(`[FCM-Dispatch] topic=${payload.topic} title="${payload.notification.title}"`);
    }
    return payload;
  }
}

module.exports = ConsoleNotificationService;
