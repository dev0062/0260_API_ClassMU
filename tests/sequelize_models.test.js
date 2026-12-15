const test = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize } = require('sequelize');

const { initModels } = require('../src/models');
const { createApp } = require('../src/app');
const { createSequelizeInstance } = require('../src/config/database');

test('Sequelize ORM Models: inisialisasi 7 tabel PostgreSQL & asosiasi relasional', () => {
  const sequelize = new Sequelize('postgres://user:pass@localhost:5432/test_db', {
    dialect: 'postgres',
    logging: false,
  });

  const models = initModels(sequelize);
  assert.equal(models.User.getTableName(), 'users');
  assert.equal(models.Admin.getTableName(), 'admin');
  assert.equal(models.Dosen.getTableName(), 'dosen');
  assert.equal(models.Mahasiswa.getTableName(), 'mahasiswa');
  assert.equal(models.MataKuliah.getTableName(), 'matakuliah');
  assert.equal(models.Krs.getTableName(), 'krs');
  assert.equal(models.InfoBroadcast.getTableName(), 'infobroadcast');
  assert.equal(models.DetailBroadcast.getTableName(), 'detail_broadcast');

  assert.ok(models.User.associations.adminProfile);
  assert.ok(models.User.associations.dosenProfile);
  assert.ok(models.User.associations.mahasiswaProfile);
  assert.ok(models.MataKuliah.associations.dosenUser);
  assert.ok(models.Krs.associations.mataKuliah);
  assert.ok(models.InfoBroadcast.associations.dosen);
  assert.ok(models.InfoBroadcast.associations.mataKuliah);
});

test('Express.js App Factory: merakit Routes -> Middleware -> Controller -> Model / ORM', () => {
  const sequelize = new Sequelize('postgres://user:pass@localhost:5432/test_db', {
    dialect: 'postgres',
    logging: false,
  });

  const app = createApp({ sequelize });
  assert.ok(app);
  assert.equal(app.locals.sequelize, sequelize);
});

test('Database Config: createSequelizeInstance mendukung variabel DB_NAME/DB_USER/DB_HOST/DB_PORT', () => {
  const prev = {
    DATABASE_URL: process.env.DATABASE_URL,
    DB_NAME: process.env.DB_NAME,
    DB_USER: process.env.DB_USER,
    DB_PASSWORD: process.env.DB_PASSWORD,
    DB_HOST: process.env.DB_HOST,
    DB_PORT: process.env.DB_PORT,
  };
  try {
    delete process.env.DATABASE_URL;
    process.env.DB_NAME = 'ClassMU';
    process.env.DB_USER = 'postgres';
    process.env.DB_PASSWORD = 'secret';
    process.env.DB_HOST = '127.0.0.1';
    process.env.DB_PORT = '5432';

    const seq = createSequelizeInstance('');
    assert.equal(seq.config.database, 'ClassMU');
    assert.equal(seq.config.username, 'postgres');
    assert.equal(seq.config.host, '127.0.0.1');
    assert.equal(Number(seq.config.port), 5432);
  } finally {
    for (const [k, v] of Object.entries(prev)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
});
