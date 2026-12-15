const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `detail_broadcast` (status baca & reaksi emoji 1-pilihan SRS v0.2).
 */
function defineDetailBroadcastModel(sequelize) {
  return sequelize.define(
    'DetailBroadcast',
    {
      detailid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      broadcastid: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      userid: {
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
      reaction: {
        type: DataTypes.STRING(16),
        allowNull: true,
      },
    },
    {
      tableName: 'detail_broadcast',
      timestamps: false,
      indexes: [
        {
          unique: true,
          fields: ['broadcastid', 'userid'],
        },
      ],
    }
  );
}

module.exports = defineDetailBroadcastModel;
