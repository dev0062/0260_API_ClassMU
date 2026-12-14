const AppError = require('../../../domain/errors/AppError');

/**
 * Use Case Profil Pengguna Aktif (GET /api/auth/me) untuk validasi sesi & role (REQ-AUTH-3 & 4).
 */
class GetCurrentProfileUseCase {
  constructor({ userRepository }) {
    this.userRepository = userRepository;
  }

  async execute(actor) {
    if (!actor || !actor.id_user) {
      throw new AppError(401, 'Pengguna belum terautentikasi.');
    }

    const user = await this.userRepository.findById(actor.id_user);
    if (!user) {
      throw new AppError(404, 'Akun pengguna tidak ditemukan.');
    }
    if (!user.is_active) {
      throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
    }
    return user;
  }
}

module.exports = GetCurrentProfileUseCase;
