const defineUserModel = require('./UserModel');
const defineMataKuliahModel = require('./MataKuliahModel');
const defineKrsModel = require('./KrsModel');
const defineInfoPengumumanModel = require('./InfoPengumumanModel');
const defineDetailBroadcastModel = require('./DetailBroadcastModel');

/**
 * Registrasi 5 Model Sequelize (3NF) beserta asosiasi relasional antar tabel.
 */
function initModels(sequelize) {
  const User = defineUserModel(sequelize);
  const MataKuliah = defineMataKuliahModel(sequelize);
  const Krs = defineKrsModel(sequelize);
  const InfoPengumuman = defineInfoPengumumanModel(sequelize);
  const DetailBroadcast = defineDetailBroadcastModel(sequelize);

  // Relasi Dosen -> MataKuliah
  User.hasMany(MataKuliah, { foreignKey: 'id_dosen', as: 'mataKuliahDiampu' });
  MataKuliah.belongsTo(User, { foreignKey: 'id_dosen', as: 'dosen' });

  // Relasi Mahasiswa <-> MataKuliah (melalui KRS)
  User.hasMany(Krs, { foreignKey: 'id_mahasiswa', as: 'krsList' });
  Krs.belongsTo(User, { foreignKey: 'id_mahasiswa', as: 'mahasiswa' });
  MataKuliah.hasMany(Krs, { foreignKey: 'id_mk', as: 'krsEntries' });
  Krs.belongsTo(MataKuliah, { foreignKey: 'id_mk', as: 'mataKuliah' });

  // Relasi MataKuliah & Dosen -> InfoPengumuman
  MataKuliah.hasMany(InfoPengumuman, { foreignKey: 'id_mk', as: 'pengumumanList' });
  InfoPengumuman.belongsTo(MataKuliah, { foreignKey: 'id_mk', as: 'mataKuliah' });
  User.hasMany(InfoPengumuman, { foreignKey: 'id_dosen', as: 'broadcastTerkirim' });
  InfoPengumuman.belongsTo(User, { foreignKey: 'id_dosen', as: 'dosen' });

  // Relasi InfoPengumuman & Mahasiswa -> DetailBroadcast (status baca)
  InfoPengumuman.hasMany(DetailBroadcast, { foreignKey: 'id_pengumuman', as: 'readDetails' });
  DetailBroadcast.belongsTo(InfoPengumuman, { foreignKey: 'id_pengumuman', as: 'pengumuman' });
  User.hasMany(DetailBroadcast, { foreignKey: 'id_mahasiswa', as: 'readLogs' });
  DetailBroadcast.belongsTo(User, { foreignKey: 'id_mahasiswa', as: 'mahasiswa' });

  return {
    User,
    MataKuliah,
    Krs,
    InfoPengumuman,
    DetailBroadcast,
  };
}

module.exports = { initModels };
