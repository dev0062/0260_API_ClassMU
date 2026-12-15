const { DataTypes } = require('sequelize');

function defineDetailBroadcastModel(sequelize) {
  return sequelize.define(
    'DetailBroadcast',
    {
      id_detail: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      id_pengumuman: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      id_mahasiswa: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      is_read: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      read_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      tableName: 'detail_broadcast',
      timestamps: false,
    }
  );
}

module.exports = defineDetailBroadcastModel;
