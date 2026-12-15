const test = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize } = require('sequelize');

const { initModels } = require('../src/models');
const { createApp } = require('../src/app');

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
