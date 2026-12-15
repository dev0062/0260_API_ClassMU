const test = require('node:test');
const assert = require('node:assert/strict');
const { Sequelize } = require('sequelize');

const { initModels } = require('../src/models');
const createContainer = require('../src/container');
const SequelizeUserRepository = require('../src/repositories/SequelizeUserRepository');
const SequelizeCourseRepository = require('../src/repositories/SequelizeCourseRepository');
const SequelizeBroadcastRepository = require('../src/repositories/SequelizeBroadcastRepository');

test('Sequelize ORM Models: inisialisasi 5 model 3NF beserta asosiasi relasional', () => {
  const sequelize = new Sequelize('postgres://user:pass@localhost:5432/test_db', {
    dialect: 'postgres',
    logging: false,
  });

  const models = initModels(sequelize);
  assert.equal(models.User.getTableName(), 'users');
  assert.equal(models.MataKuliah.getTableName(), 'mata_kuliah');
  assert.equal(models.Krs.getTableName(), 'krs');
  assert.equal(models.InfoPengumuman.getTableName(), 'info_pengumuman');
  assert.equal(models.DetailBroadcast.getTableName(), 'detail_broadcast');

  assert.ok(models.MataKuliah.associations.dosen);
  assert.ok(models.Krs.associations.mataKuliah);
  assert.ok(models.InfoPengumuman.associations.mataKuliah);
  assert.ok(models.InfoPengumuman.associations.readDetails);
  assert.ok(models.DetailBroadcast.associations.pengumuman);
});

test('Composition Root & Sequelize Repositories: createContainer merakit seluruh layer Clean Architecture', async () => {
  const sequelize = new Sequelize('postgres://user:pass@localhost:5432/test_db', {
    dialect: 'postgres',
    logging: false,
  });

  const container = createContainer(sequelize);
  assert.ok(container.models.User);
  assert.ok(container.authController);
  assert.ok(container.userController);
  assert.ok(container.courseController);
  assert.ok(container.broadcastController);
  assert.ok(container.healthController);

  // Verifikasi wrapper SequelizeUserRepository & SequelizeCourseRepository memetakan plain row
  const fakeUserModel = {
    async findByPk(id) {
      return {
        get: () => ({
          id_user: id,
          nomor_induk: 'ADM01',
          nama_lengkap: 'Admin ClassMU',
          email: 'admin@umy.ac.id',
          role: 'ADMIN',
          prodi: '',
          is_active: true,
          created_at: '2026-12-15',
          updated_at: '2026-12-15',
        }),
      };
    },
  };
  const userRepo = new SequelizeUserRepository(fakeUserModel);
  const foundUser = await userRepo.findById(1);
  assert.equal(foundUser.id_user, '1');
  assert.equal(foundUser.role, 'ADMIN');

  const courseRepo = new SequelizeCourseRepository({
    MataKuliah: {
      async findAll() {
        return [
          {
            get: () => ({
              id_mk: 3,
              kode_mk: 'TI501',
              nama_mk: 'PAM',
              kelas: 'A',
              jadwal: 'Senin',
              ruang: 'Lab',
              id_dosen: 2,
              dosen: { nama_lengkap: 'Dosen PAM' },
            }),
          },
        ];
      },
    },
    Krs: {},
    User: {},
  });
  const courses = await courseRepo.findByDosen(2);
  assert.equal(courses.length, 1);
  assert.equal(courses[0].nama_dosen, 'Dosen PAM');

  const bcRepo = new SequelizeBroadcastRepository({
    InfoPengumuman: {
      async create(payload) {
        return { get: () => ({ id_pengumuman: 9, ...payload }) };
      },
    },
    DetailBroadcast: {},
    MataKuliah: {},
    Krs: {},
    User: {},
  });
  const created = await bcRepo.create({
    id_mk: 3,
    id_dosen: 2,
    judul: 'Info Baru',
    isi_pesan: 'Konten pengumuman',
    kategori: 'UMUM',
    courseMeta: { kode_mk: 'TI501', nama_mk: 'PAM', kelas: 'A' },
  });
  assert.equal(created.id_pengumuman, '9');
  assert.equal(created.kode_mk, 'TI501');
});
