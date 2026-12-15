/**
 * HTTP Controller Health Check (memantau status layanan API & koneksi Sequelize PostgreSQL).
 */
class HealthController {
  constructor({ sequelize = null, pool = null } = {}) {
    this.sequelize = sequelize;
    this.pool = pool;
    this.check = this.check.bind(this);
  }

  async check(_req, res) {
    let dbStatus = 'connected';
    try {
      if (this.sequelize && typeof this.sequelize.authenticate === 'function') {
        await this.sequelize.authenticate();
      } else if (this.pool && typeof this.pool.query === 'function') {
        await this.pool.query('SELECT 1');
      }
    } catch (_err) {
      dbStatus = 'disconnected';
    }

    return res.json({
      status: 'ok',
      service: 'ClassMU API (PostgreSQL + Sequelize ORM - Clean Architecture)',
      database: dbStatus,
      timestamp: new Date().toISOString(),
    });
  }
}

module.exports = HealthController;
