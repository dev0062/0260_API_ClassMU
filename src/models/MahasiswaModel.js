const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `mahasiswa` (PostgreSQL).
 */
function defineMahasiswaModel(sequelize) {
  return sequelize.define(
    'Mahasiswa',
    {
      mhsid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      userid: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true,
      },
      nim: {
        type: DataTypes.STRING(20),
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
}

module.exports = defineMahasiswaModel;
