const { getSequelizeInstance } = require('../config/database');
const defineUserModel = require('./UserModel');
const defineAdminModel = require('./AdminModel');
const defineDosenModel = require('./DosenModel');
const defineMahasiswaModel = require('./MahasiswaModel');
const defineMataKuliahModel = require('./MataKuliahModel');
const defineKrsModel = require('./KrsModel');
const defineInfoBroadcastModel = require('./InfoBroadcastModel');
const defineDetailBroadcastModel = require('./DetailBroadcastModel');

/**
 * Registrasi 8 Model ORM Sequelize sesuai tabel PostgreSQL + SRS v0.2:
 * users, admin, dosen, mahasiswa, matakuliah, krs, infobroadcast, detail_broadcast.
 */
function initModels(sequelize = getSequelizeInstance()) {
  const User = defineUserModel(sequelize);
  const Admin = defineAdminModel(sequelize);
  const Dosen = defineDosenModel(sequelize);
  const Mahasiswa = defineMahasiswaModel(sequelize);
  const MataKuliah = defineMataKuliahModel(sequelize);
  const Krs = defineKrsModel(sequelize);
  const InfoBroadcast = defineInfoBroadcastModel(sequelize);
  const DetailBroadcast = defineDetailBroadcastModel(sequelize);

  // Relasi 1:1 User -> Profil Role (Admin / Dosen / Mahasiswa)
  User.hasOne(Admin, { foreignKey: 'userid', as: 'adminProfile' });
  Admin.belongsTo(User, { foreignKey: 'userid', as: 'user' });

  User.hasOne(Dosen, { foreignKey: 'userid', as: 'dosenProfile' });
  Dosen.belongsTo(User, { foreignKey: 'userid', as: 'user' });

  User.hasOne(Mahasiswa, { foreignKey: 'userid', as: 'mahasiswaProfile' });
  Mahasiswa.belongsTo(User, { foreignKey: 'userid', as: 'user' });

  // Relasi User (Dosen) -> MataKuliah
  User.hasMany(MataKuliah, { foreignKey: 'userid', as: 'mataKuliahDiampu' });
  MataKuliah.belongsTo(User, { foreignKey: 'userid', as: 'dosenUser' });

  // Relasi User (Mahasiswa) <-> MataKuliah melalui KRS
  User.hasMany(Krs, { foreignKey: 'userid', as: 'krsList' });
  Krs.belongsTo(User, { foreignKey: 'userid', as: 'mahasiswaUser' });
  MataKuliah.hasMany(Krs, { foreignKey: 'mkid', as: 'krsEntries' });
  Krs.belongsTo(MataKuliah, { foreignKey: 'mkid', as: 'mataKuliah' });

  // Relasi Dosen & MataKuliah -> InfoBroadcast
  Dosen.hasMany(InfoBroadcast, { foreignKey: 'dosenid', as: 'broadcastList' });
  InfoBroadcast.belongsTo(Dosen, { foreignKey: 'dosenid', as: 'dosen' });
  MataKuliah.hasMany(InfoBroadcast, { foreignKey: 'mkid', as: 'pengumumanList' });
  InfoBroadcast.belongsTo(MataKuliah, { foreignKey: 'mkid', as: 'mataKuliah' });

  // Relasi InfoBroadcast & User (Mahasiswa) -> DetailBroadcast (status baca & reaksi emoji)
  InfoBroadcast.hasMany(DetailBroadcast, { foreignKey: 'broadcastid', as: 'details' });
  DetailBroadcast.belongsTo(InfoBroadcast, { foreignKey: 'broadcastid', as: 'broadcast' });
  User.hasMany(DetailBroadcast, { foreignKey: 'userid', as: 'readDetails' });
  DetailBroadcast.belongsTo(User, { foreignKey: 'userid', as: 'user' });

  return {
    sequelize,
    User,
    Admin,
    Dosen,
    Mahasiswa,
    MataKuliah,
    Krs,
    InfoBroadcast,
    DetailBroadcast,
  };
}

module.exports = { initModels };
