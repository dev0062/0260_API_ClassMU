const { Sequelize } = require('sequelize');

/**
 * Factory koneksi ORM Sequelize ke PostgreSQL.
 * Connection string wajib disediakan lewat environment variable DATABASE_URL (.env).
 */
function createSequelizeInstance(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL wajib dikonfigurasi di file .env sebelum menjalankan server.');
  }

  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
    pool: {
      max: 10,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
  });
}

module.exports = { createSequelizeInstance };
