const AppError = require('../../../domain/errors/AppError');
const { toPublicUser } = require('../../../domain/entities/UserEntity');

/**
 * Use Case Autentikasi & Pembuatan JWT (REQ-AUTH-1 s/d REQ-AUTH-4).
 */
class LoginUseCase {
  constructor({ userRepository, passwordHasher, tokenService }) {
    this.userRepository = userRepository;
    this.passwordHasher = passwordHasher;
    this.tokenService = tokenService;
  }

  async execute({ nomor_induk, password } = {}) {
    if (!nomor_induk || !String(nomor_induk).trim() || !password || !String(password).trim()) {
      throw new AppError(400, 'Username dan Password wajib diisi');
    }

    const user = await this.userRepository.findByIdentifierWithSecret(String(nomor_induk).trim());
    if (!user) {
      throw new AppError(401, 'NIM/NIDN atau password salah');
    }

    const passwordValid = await this.passwordHasher.compare(String(password), user.password_hash);
    if (!passwordValid) {
      throw new AppError(401, 'NIM/NIDN atau password salah');
    }

    if (!user.is_active) {
      throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
    }

    const token = this.tokenService.sign({
      id_user: user.id_user,
      role: user.role,
      nomor_induk: user.nomor_induk,
    });

    return {
      token,
      user: toPublicUser(user),
    };
  }
}

module.exports = LoginUseCase;
