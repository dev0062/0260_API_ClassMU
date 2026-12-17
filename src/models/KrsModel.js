const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Krs',
    {
      krsid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      nim: {
        type: DataTypes.STRING(11),
        allowNull: false,
      },
      kodemk: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      kelas: {
        type: DataTypes.STRING(2),
        allowNull: false,
      },
    },
    {
      tableName: 'krs',
      timestamps: false,
    }
  );
