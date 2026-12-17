const { getSequelizeInstance } = require('../config/database');
const defineUserModel = require('./UserModel');
const defineAdminModel = require('./AdminModel');
const defineDosenModel = require('./DosenModel');
const defineMahasiswaModel = require('./MahasiswaModel');
const defineMataKuliahModel = require('./MataKuliahModel');
const defineKrsModel = require('./KrsModel');
const defineInfoBroadcastModel = require('./InfoBroadcastModel');

/**
 * Registrasi 7 Model ORM Sequelize sesuai tabel PostgreSQL:
 * users (PK username), admin (PK nik), dosen (PK nidn), mahasiswa (PK nim),
 * matakuliah (PK kodemk), krs (PK krsid), infobroadcast (PK broadcastid).
 */
function initModels(sequelize = getSequelizeInstance()) {
  const User = defineUserModel(sequelize);
  const Admin = defineAdminModel(sequelize);
  const Dosen = defineDosenModel(sequelize);
  const Mahasiswa = defineMahasiswaModel(sequelize);
  const MataKuliah = defineMataKuliahModel(sequelize);
  const Krs = defineKrsModel(sequelize);
  const InfoBroadcast = defineInfoBroadcastModel(sequelize);

  // Relasi 1:1 User -> Profil Role (Admin / Dosen / Mahasiswa)
  User.hasOne(Admin, { foreignKey: 'username', sourceKey: 'username', as: 'adminProfile' });
  Admin.belongsTo(User, { foreignKey: 'username', targetKey: 'username', as: 'user' });

  User.hasOne(Dosen, { foreignKey: 'username', sourceKey: 'username', as: 'dosenProfile' });
  Dosen.belongsTo(User, { foreignKey: 'username', targetKey: 'username', as: 'user' });

  User.hasOne(Mahasiswa, { foreignKey: 'username', sourceKey: 'username', as: 'mahasiswaProfile' });
  Mahasiswa.belongsTo(User, { foreignKey: 'username', targetKey: 'username', as: 'user' });

  // Relasi Dosen (nidn) -> MataKuliah
  Dosen.hasMany(MataKuliah, { foreignKey: 'nidn', sourceKey: 'nidn', as: 'mataKuliahDiampu' });
  MataKuliah.belongsTo(Dosen, { foreignKey: 'nidn', targetKey: 'nidn', as: 'dosen' });

  // Relasi Mahasiswa (nim) <-> MataKuliah (kodemk) melalui KRS
  Mahasiswa.hasMany(Krs, { foreignKey: 'nim', sourceKey: 'nim', as: 'krsList' });
  Krs.belongsTo(Mahasiswa, { foreignKey: 'nim', targetKey: 'nim', as: 'mahasiswa' });
  MataKuliah.hasMany(Krs, { foreignKey: 'kodemk', sourceKey: 'kodemk', as: 'krsEntries' });
  Krs.belongsTo(MataKuliah, { foreignKey: 'kodemk', targetKey: 'kodemk', as: 'mataKuliah' });

  // Relasi Dosen & MataKuliah -> InfoBroadcast
  Dosen.hasMany(InfoBroadcast, { foreignKey: 'nidn', sourceKey: 'nidn', as: 'broadcastList' });
  InfoBroadcast.belongsTo(Dosen, { foreignKey: 'nidn', targetKey: 'nidn', as: 'dosen' });
  MataKuliah.hasMany(InfoBroadcast, { foreignKey: 'kodemk', sourceKey: 'kodemk', as: 'pengumumanList' });
  InfoBroadcast.belongsTo(MataKuliah, { foreignKey: 'kodemk', targetKey: 'kodemk', as: 'mataKuliah' });

  return {
    sequelize,
    User,
    Admin,
    Dosen,
    Mahasiswa,
    MataKuliah,
    Krs,
    InfoBroadcast,
  };
}

module.exports = { initModels };
