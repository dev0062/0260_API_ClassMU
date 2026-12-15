const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `infobroadcast` (PostgreSQL).
 */
function defineInfoBroadcastModel(sequelize) {
  return sequelize.define(
    'InfoBroadcast',
    {
      broadcastid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      dosenid: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      mkid: {
        type: DataTypes.INTEGER,
        allowNull: false,
      },
      judul: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      isi_pesan: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      kategori: {
        type: DataTypes.STRING(15),
        allowNull: false,
        validate: {
          isIn: [['JADWAL', 'TUGAS', 'RUANGAN', 'UMUM']],
        },
      },
      created_at: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
      },
      updated_at: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      tableName: 'infobroadcast',
      timestamps: false,
    }
  );
}

module.exports = defineInfoBroadcastModel;
