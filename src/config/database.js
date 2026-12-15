const { Sequelize } = require('sequelize');

let cachedSequelize = null;

/**
 * Factory koneksi ORM Sequelize ke PostgreSQL (mendukung lokal & cloud/Vercel Postgres).
 * Connection string wajib disediakan lewat environment variable DATABASE_URL (.env / Vercel Env).
 */
function createSequelizeInstance(databaseUrl = process.env.DATABASE_URL) {
  if (!databaseUrl) {
    throw new Error('DATABASE_URL wajib dikonfigurasi di file .env atau Environment Vercel.');
  }

  const isLocal =
    databaseUrl.includes('localhost') ||
    databaseUrl.includes('127.0.0.1') ||
    process.env.DATABASE_SSL === 'false';

  const useSsl = process.env.DATABASE_SSL === 'true' || !isLocal;

  return new Sequelize(databaseUrl, {
    dialect: 'postgres',
    logging: false,
    ...(useSsl
      ? {
          dialectOptions: {
            ssl: {
              require: true,
              rejectUnauthorized: false,
            },
          },
        }
      : {}),
    pool: {
      max: 5,
      min: 0,
      acquire: 30000,
      idle: 10000,
    },
  });
}

function getSequelizeInstance() {
  if (!cachedSequelize) {
    cachedSequelize = createSequelizeInstance();
  }
  return cachedSequelize;
}

module.exports = {
  createSequelizeInstance,
  getSequelizeInstance,
};
