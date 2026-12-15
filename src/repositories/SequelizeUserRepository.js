const { Op } = require('sequelize');
const { toPublicUser } = require('../domain/entities/UserEntity');

const USER_PUBLIC_ATTRIBUTES = [
  'id_user',
  'nomor_induk',
  'nama_lengkap',
  'email',
  'role',
  'prodi',
  'is_active',
  'created_at',
  'updated_at',
];

/**
 * Implementasi UserRepository berbasis Sequelize ORM untuk tabel `users` (REQ-ADM-1..5).
 */
class SequelizeUserRepository {
  constructor(UserModel) {
    this.UserModel = UserModel;
  }

  async findByIdentifierWithSecret(identifier) {
    const clean = String(identifier || '').trim();
    const row = await this.UserModel.findOne({
      where: {
        [Op.or]: [
          { nomor_induk: { [Op.iLike]: clean } },
          { email: { [Op.iLike]: clean } },
        ],
      },
      attributes: [...USER_PUBLIC_ATTRIBUTES, 'password_hash'],
    });
    return row ? row.get({ plain: true }) : null;
  }

  async findById(id) {
    const row = await this.UserModel.findByPk(id, {
      attributes: USER_PUBLIC_ATTRIBUTES,
    });
    return row ? toPublicUser(row.get({ plain: true })) : null;
  }

  async findAll({ search = '', role = null } = {}) {
    const where = {};
    if (role) {
      where.role = role;
    }
    if (search && search.trim()) {
      const pattern = `%${search.trim()}%`;
      where[Op.or] = [
        { nama_lengkap: { [Op.iLike]: pattern } },
        { nomor_induk: { [Op.iLike]: pattern } },
        { email: { [Op.iLike]: pattern } },
      ];
    }

    const rows = await this.UserModel.findAll({
      where,
      attributes: USER_PUBLIC_ATTRIBUTES,
      order: [['created_at', 'DESC']],
    });
    return rows.map((row) => toPublicUser(row.get({ plain: true })));
  }

  async create({ nomor_induk, nama_lengkap, email, password_hash, role, prodi, is_active }) {
    const created = await this.UserModel.create({
      nomor_induk,
      nama_lengkap,
      email,
      password_hash,
      role,
      prodi,
      is_active,
    });
    return toPublicUser(created.get({ plain: true }));
  }

  async update(id, { nomor_induk, nama_lengkap, email, role, prodi, is_active }) {
    const user = await this.UserModel.findByPk(id);
    if (!user) return null;

    await user.update({
      nomor_induk,
      nama_lengkap,
      email,
      role,
      prodi,
      is_active,
    });
    return toPublicUser(user.get({ plain: true }));
  }

  async updatePassword(id, passwordHash) {
    const [affectedCount] = await this.UserModel.update(
      { password_hash: passwordHash },
      { where: { id_user: id } }
    );
    return affectedCount > 0;
  }

  async updateFcmToken(id, fcmToken) {
    const [affectedCount] = await this.UserModel.update(
      { fcm_token: fcmToken },
      { where: { id_user: id } }
    );
    return affectedCount > 0;
  }

  async deleteById(id) {
    const deletedCount = await this.UserModel.destroy({
      where: { id_user: id },
    });
    return deletedCount > 0;
  }
}

module.exports = SequelizeUserRepository;
