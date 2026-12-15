const { DataTypes } = require('sequelize');

function defineInfoPengumumanModel(sequelize) {
  return sequelize.define(
    'InfoPengumuman',
    {
      id_pengumuman: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      id_mk: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      id_dosen: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      judul: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      isi_pesan: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      kategori: {
        type: DataTypes.ENUM('JADWAL', 'TUGAS', 'RUANGAN', 'UMUM'),
        allowNull: false,
        defaultValue: 'UMUM',
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      tableName: 'info_pengumuman',
      timestamps: false,
    }
  );
}

module.exports = defineInfoPengumumanModel;
