const AppError = require('../../domain/errors/AppError');
const { DEFAULT_PRODI } = require('../../domain/constants/srsRules');
const {
  isValidEmail,
  assertValidRole,
  assertValidPassword,
} = require('../../domain/validators/srsValidators');

/**
 * Use Case Manajemen Pengguna oleh Admin (REQ-ADM-1 s/d REQ-ADM-5).
 */
class ManageUsersUseCase {
  constructor({ userRepository, passwordHasher }) {
    this.userRepository = userRepository;
    this.passwordHasher = passwordHasher;
  }

  async listUsers({ search = '', role = null } = {}) {
    if (role) {
      assertValidRole(role);
    }
    return this.userRepository.findAll({ search, role });
  }

  async createUser({ nomor_induk, nama_lengkap, email, password, role, prodi, is_active = true } = {}) {
    if (!nomor_induk || !nama_lengkap || !email || !password || !role) {
      throw new AppError(400, 'Seluruh kolom wajib harus diisi.');
    }
    if (!isValidEmail(email)) {
      throw new AppError(400, 'Format email tidak valid.');
    }
    assertValidRole(role);
    assertValidPassword(password, 'Kata sandi');

    const password_hash = await this.passwordHasher.hash(String(password));
    try {
      return await this.userRepository.create({
        nomor_induk: String(nomor_induk).trim(),
        nama_lengkap: String(nama_lengkap).trim(),
        email: String(email).trim(),
        password_hash,
        role,
        prodi: prodi ? String(prodi).trim() : DEFAULT_PRODI,
        is_active: Boolean(is_active),
      });
    } catch (err) {
      if (
        err &&
        (err.code === '23505' ||
          err.original?.code === '23505' ||
          err.name === 'SequelizeUniqueConstraintError')
      ) {
        throw new AppError(409, 'NIM/NIDN atau Email sudah terdaftar.');
      }
      throw err;
    }
  }

  async updateUser(id, { nomor_induk, nama_lengkap, email, role, prodi, is_active } = {}, actorUserId = null) {
    if (!nomor_induk || !nama_lengkap || !email || !role) {
      throw new AppError(400, 'Nomor induk, nama lengkap, email, dan role wajib diisi.');
    }
    if (!isValidEmail(email)) {
      throw new AppError(400, 'Format email tidak valid.');
    }
    assertValidRole(role);

    if (actorUserId && String(actorUserId) === String(id) && is_active === false) {
      throw new AppError(400, 'Admin tidak dapat menonaktifkan akunnya sendiri yang sedang aktif.');
    }

    try {
      const updated = await this.userRepository.update(id, {
        nomor_induk: String(nomor_induk).trim(),
        nama_lengkap: String(nama_lengkap).trim(),
        email: String(email).trim(),
        role,
        prodi: prodi ? String(prodi).trim() : DEFAULT_PRODI,
        is_active: Boolean(is_active),
      });
      if (!updated) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      return updated;
    } catch (err) {
      if (
        err &&
        (err.code === '23505' ||
          err.original?.code === '23505' ||
          err.name === 'SequelizeUniqueConstraintError')
      ) {
        throw new AppError(409, 'NIM/NIDN atau Email sudah digunakan akun lain.');
      }
      throw err;
    }
  }

  async resetPassword(id, { new_password } = {}) {
    assertValidPassword(new_password, 'Kata sandi baru');

    const passwordHash = await this.passwordHasher.hash(String(new_password));
    const ok = await this.userRepository.updatePassword(id, passwordHash);
    if (!ok) {
      throw new AppError(404, 'Pengguna tidak ditemukan.');
    }
    return { message: 'Kata sandi pengguna berhasil direset.' };
  }

  async deleteUser(actorUserId, targetUserId) {
    if (String(actorUserId) === String(targetUserId)) {
      throw new AppError(400, 'Admin tidak dapat menghapus akunnya sendiri yang sedang aktif.');
    }
    const deleted = await this.userRepository.deleteById(targetUserId);
    if (!deleted) {
      throw new AppError(404, 'Pengguna tidak ditemukan.');
    }
  }
}

module.exports = ManageUsersUseCase;
