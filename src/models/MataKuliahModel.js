const { DataTypes } = require('sequelize');

function defineMataKuliahModel(sequelize) {
  return sequelize.define(
    'MataKuliah',
    {
      id_mk: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      kode_mk: {
        type: DataTypes.STRING(20),
        allowNull: false,
        unique: true,
      },
      nama_mk: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      kelas: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      jadwal: {
        type: DataTypes.STRING(60),
        allowNull: false,
        defaultValue: '',
      },
      ruang: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: '',
      },
      id_dosen: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
    },
    {
      tableName: 'mata_kuliah',
      timestamps: false,
    }
  );
}

module.exports = defineMataKuliahModel;
