const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `matakuliah` (PostgreSQL).
 */
function defineMataKuliahModel(sequelize) {
  return sequelize.define(
    'MataKuliah',
    {
      mkid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      kodemk: {
        type: DataTypes.STRING(20),
        allowNull: false,
        unique: true,
      },
      namamk: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      kelas: {
        type: DataTypes.STRING(2),
        allowNull: false,
      },
      userid: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
    },
    {
      tableName: 'matakuliah',
      timestamps: false,
    }
  );
}

module.exports = defineMataKuliahModel;
