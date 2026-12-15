const { DataTypes } = require('sequelize');

function defineKrsModel(sequelize) {
  return sequelize.define(
    'Krs',
    {
      id_krs: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      id_mahasiswa: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      id_mk: {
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
