const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'MataKuliah',
    {
      kodemk: {
        type: DataTypes.STRING(10),
        primaryKey: true,
        allowNull: false,
      },
      namamk: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      nidn: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      semester: {
        type: DataTypes.STRING(2),
        allowNull: false,
      },
      kelas: {
        type: DataTypes.STRING(30),
        allowNull: true,
      },
    },
    {
      tableName: 'matakuliah',
      timestamps: false,
    }
  );
