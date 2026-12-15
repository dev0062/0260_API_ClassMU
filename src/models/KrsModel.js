const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `krs` (PostgreSQL).
 */
function defineKrsModel(sequelize) {
  return sequelize.define(
    'Krs',
    {
      krsid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      userid: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      mkid: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      semester: {
        type: DataTypes.STRING(20),
        allowNull: false,
      },
    },
    {
      tableName: 'krs',
      timestamps: false,
    }
  );
}

module.exports = defineKrsModel;
