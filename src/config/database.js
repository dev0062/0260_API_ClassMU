const { Sequelize } = require('sequelize');

let cachedSequelize = null;

/**
 * Factory koneksi ORM Sequelize ke PostgreSQL (mendukung DATABASE_URL maupun DB_NAME/DB_USER/DB_PASSWORD/DB_HOST/DB_PORT).
 */
function createSequelizeInstance(databaseUrl = process.env.DATABASE_URL) {
  const poolConfig = {
    max: 5,
    min: 0,
    acquire: 30000,
    idle: 10000,
  };

  if (databaseUrl) {
    const isLocal =
      databaseUrl.includes('localhost') ||
      databaseUrl.includes('127.0.0.1') ||
      process.env.DATABASE_SSL === 'false';
    const useSsl = process.env.DATABASE_SSL === 'true' || !isLocal;

    return new Sequelize(databaseUrl, {
      dialect: 'postgres',
      logging: false,
      ...(useSsl
        ? { dialectOptions: { ssl: { require: true, rejectUnauthorized: false } } }
        : {}),
      pool: poolConfig,
    });
  }

  const { DB_NAME, DB_USER, DB_PASSWORD, DB_HOST, DB_PORT } = process.env;
  if (DB_NAME && DB_USER && DB_HOST) {
    const isLocal =
      DB_HOST === 'localhost' ||
      DB_HOST === '127.0.0.1' ||
      process.env.DATABASE_SSL === 'false';
    const useSsl = process.env.DATABASE_SSL === 'true' || !isLocal;

    return new Sequelize(DB_NAME, DB_USER, DB_PASSWORD || '', {
      host: DB_HOST,
      port: Number(DB_PORT) || 5432,
      dialect: 'postgres',
      logging: false,
      ...(useSsl
        ? { dialectOptions: { ssl: { require: true, rejectUnauthorized: false } } }
        : {}),
      pool: poolConfig,
    });
  }

  throw new Error(
    'Konfigurasi database belum diisi di .env (gunakan DATABASE_URL atau DB_NAME, DB_USER, DB_PASSWORD, DB_HOST, DB_PORT).'
  );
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
