const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `dosen` (PostgreSQL).
 */
function defineDosenModel(sequelize) {
  return sequelize.define(
    'Dosen',
    {
      dosenid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      userid: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      nidn: {
        type: DataTypes.STRING(20),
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
}

module.exports = defineDosenModel;
