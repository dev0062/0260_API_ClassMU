const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `admin` (PostgreSQL).
 */
function defineAdminModel(sequelize) {
  return sequelize.define(
    'Admin',
    {
      adminid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      userid: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      namaadmin: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      email: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true,
      },
    },
    {
      tableName: 'admin',
      timestamps: false,
    }
  );
}

module.exports = defineAdminModel;
