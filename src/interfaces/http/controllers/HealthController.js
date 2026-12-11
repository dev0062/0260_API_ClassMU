/**
 * HTTP Controller Health Check (memantau status layanan API & koneksi database PostgreSQL).
 */
class HealthController {
  constructor({ pool }) {
    this.pool = pool;
    this.check = this.check.bind(this);
  }

  async check(_req, res) {
    let dbStatus = 'connected';
    try {
      if (this.pool && typeof this.pool.query === 'function') {
        await this.pool.query('SELECT 1');
      }
    } catch (_err) {
      dbStatus = 'disconnected';
    }

    return res.json({
      status: 'ok',
      service: 'ClassMU API (PostgreSQL - Clean Architecture)',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  }
}

module.exports = HealthController;
