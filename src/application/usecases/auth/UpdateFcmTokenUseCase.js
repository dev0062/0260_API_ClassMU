const AppError = require('../../../domain/errors/AppError');

/**
 * Use Case Registrasi/Pembaruan Token FCM Perangkat Android (SRS 4.3 & REQ-DSN-4).
 */
class UpdateFcmTokenUseCase {
  constructor({ userRepository }) {
    this.userRepository = userRepository;
  }

  async execute(actor, { fcm_token } = {}) {
    if (!actor || !actor.id_user) {
      throw new AppError(401, 'Pengguna belum terautentikasi.');
    }
    const cleanToken = fcm_token ? String(fcm_token).trim() : '';
    if (!cleanToken) {
      throw new AppError(400, 'Token FCM perangkat wajib diisi.');
    }

    const updated = await this.userRepository.updateFcmToken(actor.id_user, cleanToken);
    if (!updated) {
      throw new AppError(404, 'Akun pengguna tidak ditemukan.');
    }
    return { message: 'Token FCM perangkat berhasil diperbarui.' };
  }
}

module.exports = UpdateFcmTokenUseCase;
