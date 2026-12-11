const AppError = require('../../../domain/errors/AppError');
const {
  ALLOWED_ROLES,
  MIN_PASSWORD_LENGTH,
  DEFAULT_PRODI,
} = require('../../../domain/constants/srsRules');

/**
 * Use Case Manajemen Pengguna oleh Admin (REQ-ADM-1 s/d REQ-ADM-5).
 */
class ManageUsersUseCase {
  constructor({ userRepository, passwordHasher }) {
    this.userRepository = userRepository;
    this.passwordHasher = passwordHasher;
  }

  async listUsers() {
    return this.userRepository.findAll();
  }

  async createUser({ nomor_induk, nama_lengkap, email, password, role, prodi, is_active = true } = {}) {
    if (!nomor_induk || !nama_lengkap || !email || !password || !role) {
      throw new AppError(400, 'Seluruh kolom wajib harus diisi.');
    }
    if (!ALLOWED_ROLES.includes(role)) {
      throw new AppError(400, 'Role pengguna tidak valid.');
    }
    if (String(password).trim().length < MIN_PASSWORD_LENGTH) {
      throw new AppError(400, `Kata sandi minimal ${MIN_PASSWORD_LENGTH} karakter.`);
    }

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
      if (err && err.code === '23505') {
        throw new AppError(409, 'NIM/NIDN atau Email sudah terdaftar.');
      }
      throw err;
    }
  }

  async updateUser(id, { nomor_induk, nama_lengkap, email, role, prodi, is_active } = {}) {
    if (!nomor_induk || !nama_lengkap || !email || !role) {
      throw new AppError(400, 'Nomor induk, nama lengkap, email, dan role wajib diisi.');
    }
    if (!ALLOWED_ROLES.includes(role)) {
      throw new AppError(400, 'Role pengguna tidak valid.');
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
      if (err && err.code === '23505') {
        throw new AppError(409, 'NIM/NIDN atau Email sudah digunakan akun lain.');
      }
      throw err;
    }
  }

  async resetPassword(id, { new_password } = {}) {
    if (!new_password || String(new_password).trim().length < MIN_PASSWORD_LENGTH) {
      throw new AppError(400, `Kata sandi baru minimal ${MIN_PASSWORD_LENGTH} karakter.`);
    }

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
