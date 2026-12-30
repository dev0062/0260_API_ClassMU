const { getActiveSemesterConfig } = require('../utils/srsRules');

/**
 * Controller Health Check (memantau status layanan Express.js, PostgreSQL Sequelize, & periode aktif).
 */
class HealthController {
  constructor({ sequelize = null } = {}) {
    this.sequelize = sequelize;
    this.check = this.check.bind(this);
  }

  async check(_req, res) {
    let dbStatus = 'connected';
    try {
      if (this.sequelize && typeof this.sequelize.authenticate === 'function') {
        await this.sequelize.authenticate();
      }
    } catch (_err) {
      dbStatus = 'disconnected';
    }

    return res.json({
      status: 'ok',
      service: 'ClassMU API (Express.js - Vercel + Sequelize ORM)',
      database: dbStatus,
      active_period: getActiveSemesterConfig(),
      timestamp: new Date().toISOString(),
    });
  }
}

module.exports = HealthController;
