const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'User',
    {
      username: {
        type: DataTypes.STRING(50),
        primaryKey: true,
        allowNull: false,
      },
      pass: {
        type: DataTypes.STRING(72),
        allowNull: false,
      },
      status: {
        type: DataTypes.STRING(10),
        allowNull: false,
        validate: {
          isIn: [['admin', 'dosen', 'mhs']],
        },
      },
      is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
      },
    },
    {
      tableName: 'users',
      timestamps: false,
    }
  );
