const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Admin',
    {
      nik: {
        type: DataTypes.STRING(16),
        primaryKey: true,
        allowNull: false,
      },
      username: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      namaadmin: {
        type: DataTypes.STRING(50),
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
    },
    {
      tableName: 'admin',
      timestamps: false,
    }
  );
