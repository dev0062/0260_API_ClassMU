const { DataTypes } = require('sequelize');

module.exports = (sequelize) =>
  sequelize.define(
    'InfoBroadcast',
    {
      broadcastid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      nidn: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      kodemk: {
        type: DataTypes.STRING(10),
        allowNull: false,
      },
      kelas: {
        type: DataTypes.STRING(5),
        allowNull: false,
        defaultValue: 'ALL',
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
      attachment_uri: {
        type: DataTypes.TEXT,
        allowNull: true,
      },
      attachment_name: {
        type: DataTypes.STRING(255),
        allowNull: true,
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
