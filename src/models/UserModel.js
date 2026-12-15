const { DataTypes } = require('sequelize');

/**
 * Model ORM Sequelize untuk tabel `users` (PostgreSQL).
 */
function defineUserModel(sequelize) {
  return sequelize.define(
    'User',
    {
      userid: {
        type: DataTypes.INTEGER,
        primaryKey: true,
        autoIncrement: true,
      },
      username: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true,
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
}

module.exports = defineUserModel;
