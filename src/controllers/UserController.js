const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { assertValidRole, assertValidPassword, assertUserFieldConstraints } = require('../utils/srsValidators');
const { toDbStatus, toUserDto } = require('../utils/dtoMapper');

const PROFILE_INCLUDES = [
  { association: 'adminProfile', required: false },
  { association: 'dosenProfile', required: false },
  { association: 'mahasiswaProfile', required: false },
];

/**
 * Controller Manajemen User oleh Admin — CRUDS + Status Aktif/Nonaktif + Reset Password (REQ-ADM-1..5).
 */
class UserController {
  constructor({ models, passwordHasher, realtimeHub = null }) {
    this.models = models;
    this.passwordHasher = passwordHasher;
    this.realtimeHub = realtimeHub;
    this.list = this.list.bind(this);
    this.detail = this.detail.bind(this);
    this.create = this.create.bind(this);
    this.update = this.update.bind(this);
    this.toggleStatus = this.toggleStatus.bind(this);
    this.resetPassword = this.resetPassword.bind(this);
    this.remove = this.remove.bind(this);
  }

  async _createRoleProfile(dbStatus, { userid, nomorInduk, namaLengkap, email }, transaction) {
    const { Admin, Dosen, Mahasiswa } = this.models;
    if (dbStatus === 'admin') {
      return Admin.create({ userid, namaadmin: namaLengkap, email }, { transaction });
    }
    if (dbStatus === 'dosen') {
      return Dosen.create({ userid, nidn: nomorInduk, namadosen: namaLengkap, email }, { transaction });
    }
    return Mahasiswa.create({ userid, nim: nomorInduk, namamhs: namaLengkap, email }, { transaction });
  }

  async _deleteRoleProfiles(userid, transaction) {
    const { Admin, Dosen, Mahasiswa } = this.models;
    await Promise.all([
      Admin.destroy({ where: { userid }, transaction }),
      Dosen.destroy({ where: { userid }, transaction }),
      Mahasiswa.destroy({ where: { userid }, transaction }),
    ]);
  }

  async _assertEmailAvailableAcrossTables(cleanEmail, excludeUserId = null) {
    const { Admin, Dosen, Mahasiswa } = this.models;
    if (!Admin || !Dosen || !Mahasiswa) return;
    const where = {
      email: { [Op.iLike]: cleanEmail },
      ...(excludeUserId ? { userid: { [Op.ne]: excludeUserId } } : {}),
    };
    const [a, d, m] = await Promise.all([
      Admin.findOne({ where, attributes: ['userid'] }),
      Dosen.findOne({ where, attributes: ['userid'] }),
      Mahasiswa.findOne({ where, attributes: ['userid'] }),
    ]);
    if (a || d || m) {
      throw new AppError(409, 'Email sudah terdaftar.');
    }
  }

  async list(req, res, next) {
    try {
      const { search = '', role = null, is_active = null } = req.query || {};
      const where = {};
      if (role) {
        assertValidRole(role);
        where.status = toDbStatus(role);
      }
      if (is_active === 'true' || is_active === 'false') {
        where.is_active = is_active === 'true';
      }

      const rows = await this.models.User.findAll({
        where,
        include: PROFILE_INCLUDES,
        order: [['userid', 'DESC']],
      });

      const keyword = String(search || '').trim().toLowerCase();
      const users = rows
        .map(toUserDto)
        .filter((u) => {
          if (!keyword) return true;
          return (
            u.nama_lengkap.toLowerCase().includes(keyword) ||
            u.nomor_induk.toLowerCase().includes(keyword) ||
            u.email.toLowerCase().includes(keyword)
          );
        });

      return res.json(users);
    } catch (err) {
      return next(err);
    }
  }

  async detail(req, res, next) {
    try {
      const row = await this.models.User.findByPk(req.params.id, { include: PROFILE_INCLUDES });
      if (!row) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      return res.json(toUserDto(row));
    } catch (err) {
      return next(err);
    }
  }

  async create(req, res, next) {
    try {
      const { nomor_induk, nama_lengkap, email, password, role, is_active = true } = req.body || {};
      if (!nomor_induk || !nama_lengkap || !email || !password || !role) {
        throw new AppError(400, 'Seluruh kolom wajib harus diisi.');
      }
      assertValidRole(role);
      const { nomorInduk: cleanNomorInduk, namaLengkap: cleanNama, email: cleanEmail } =
        assertUserFieldConstraints(role, { nomor_induk, nama_lengkap, email });
      assertValidPassword(password, 'Kata sandi');
      await this._assertEmailAvailableAcrossTables(cleanEmail);

      const dbStatus = toDbStatus(role);
      const hashedPass = await this.passwordHasher.hash(String(password));

      const createdUserId = await this.models.sequelize.transaction(async (transaction) => {
        const createdUser = await this.models.User.create(
          { username: cleanNomorInduk, pass: hashedPass, status: dbStatus, is_active: Boolean(is_active) },
          { transaction }
        );
        await this._createRoleProfile(
          dbStatus,
          {
            userid: createdUser.userid,
            nomorInduk: cleanNomorInduk,
            namaLengkap: cleanNama,
            email: cleanEmail,
          },
          transaction
        );
        return createdUser.userid;
      });

      const fullUser = await this.models.User.findByPk(createdUserId, { include: PROFILE_INCLUDES });
      const dto = toUserDto(fullUser);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      return res.status(201).json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async update(req, res, next) {
    try {
      const { id } = req.params;
      const actorId = req.user ? req.user.id_user : null;
      const { nomor_induk, nama_lengkap, email, role, is_active } = req.body || {};

      if (!nomor_induk || !nama_lengkap || !email || !role) {
        throw new AppError(400, 'Nomor induk, nama lengkap, email, dan role wajib diisi.');
      }
      assertValidRole(role);
      const { nomorInduk: cleanNomorInduk, namaLengkap: cleanNama, email: cleanEmail } =
        assertUserFieldConstraints(role, { nomor_induk, nama_lengkap, email });

      if (actorId && String(actorId) === String(id) && is_active === false) {
        throw new AppError(400, 'Admin tidak dapat menonaktifkan akunnya sendiri yang sedang aktif.');
      }

      const existing = await this.models.User.findByPk(id);
      if (!existing) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      await this._assertEmailAvailableAcrossTables(cleanEmail, existing.userid);
      const targetStatus = toDbStatus(role);
      const nextActive = is_active === undefined ? existing.is_active : Boolean(is_active);

      await this.models.sequelize.transaction(async (transaction) => {
        if (existing.status !== targetStatus) {
          await this._deleteRoleProfiles(existing.userid, transaction);
          await existing.update(
            { username: cleanNomorInduk, status: targetStatus, is_active: nextActive },
            { transaction }
          );
          await this._createRoleProfile(
            targetStatus,
            {
              userid: existing.userid,
              nomorInduk: cleanNomorInduk,
              namaLengkap: cleanNama,
              email: cleanEmail,
            },
            transaction
          );
          return;
        }

        await existing.update({ username: cleanNomorInduk, is_active: nextActive }, { transaction });
        if (targetStatus === 'admin') {
          await this.models.Admin.update(
            { namaadmin: cleanNama, email: cleanEmail },
            { where: { userid: existing.userid }, transaction }
          );
        } else if (targetStatus === 'dosen') {
          await this.models.Dosen.update(
            { nidn: cleanNomorInduk, namadosen: cleanNama, email: cleanEmail },
            { where: { userid: existing.userid }, transaction }
          );
        } else {
          await this.models.Mahasiswa.update(
            { nim: cleanNomorInduk, namamhs: cleanNama, email: cleanEmail },
            { where: { userid: existing.userid }, transaction }
          );
        }
      });

      const updated = await this.models.User.findByPk(existing.userid, { include: PROFILE_INCLUDES });
      const dto = toUserDto(updated);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      return res.json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async toggleStatus(req, res, next) {
    try {
      const targetId = req.params.id;
      const actorId = req.user ? req.user.id_user : null;
      const existing = await this.models.User.findByPk(targetId, { include: PROFILE_INCLUDES });
      if (!existing) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      const nextActive = req.body && req.body.is_active !== undefined
        ? Boolean(req.body.is_active)
        : !existing.is_active;

      if (actorId && String(actorId) === String(targetId) && !nextActive) {
        throw new AppError(400, 'Admin tidak dapat menonaktifkan akunnya sendiri yang sedang aktif.');
      }

      await existing.update({ is_active: nextActive });
      const dto = toUserDto(existing);
      this.realtimeHub?.publish('users_updated', { id_user: dto.id_user });
      return res.json(dto);
    } catch (err) {
      return next(err);
    }
  }

  async resetPassword(req, res, next) {
    try {
      const { new_password } = req.body || {};
      assertValidPassword(new_password, 'Kata sandi baru');

      const hashedPass = await this.passwordHasher.hash(String(new_password));
      const [affected] = await this.models.User.update(
        { pass: hashedPass },
        { where: { userid: req.params.id } }
      );
      if (!affected) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      return res.json({ message: 'Kata sandi pengguna berhasil direset.' });
    } catch (err) {
      return next(err);
    }
  }

  async remove(req, res, next) {
    try {
      const actorUserId = req.user.id_user;
      const targetUserId = req.params.id;

      if (String(actorUserId) === String(targetUserId)) {
        throw new AppError(400, 'Admin tidak dapat menghapus akunnya sendiri yang sedang aktif.');
      }

      const existing = await this.models.User.findByPk(targetUserId);
      if (!existing) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      await this.models.sequelize.transaction(async (transaction) => {
        await this._deleteRoleProfiles(existing.userid, transaction);
        await this.models.User.destroy({ where: { userid: existing.userid }, transaction });
      });
      this.realtimeHub?.publish('users_updated', { id_user: String(targetUserId) });

      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = UserController;
