const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'Dosen',
    {
      nidn: {
        type: DataTypes.STRING(10),
        primaryKey: true,
        allowNull: false,
      },
      username: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
      },
      namadosen: {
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
      tableName: 'dosen',
      timestamps: false,
    }
  );
