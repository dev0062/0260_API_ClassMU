const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Mahasiswa',
    {
      nim: {
        type: DataTypes.STRING(11),
        primaryKey: true,
        allowNull: false,
      },
      username: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      namamhs: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      fcm_token: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
    },
    {
      tableName: 'mahasiswa',
      timestamps: false,
    }
  );
