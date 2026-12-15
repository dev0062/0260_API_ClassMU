const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { USER_ROLES } = require('../utils/srsRules');
const { assertValidPassword, assertUserFieldConstraints } = require('../utils/srsValidators');
const { toDbStatus, toUserDto } = require('../utils/dtoMapper');

const PROFILE_INCLUDES = [
  { association: 'adminProfile', required: false },
  { association: 'dosenProfile', required: false },
  { association: 'mahasiswaProfile', required: false },
];

/**
 * Controller Autentikasi: Register, Login, Refresh Token, Profil Aktif, & Token FCM.
 */
class AuthController {
  constructor({ models, passwordHasher, tokenService }) {
    this.models = models;
    this.passwordHasher = passwordHasher;
    this.tokenService = tokenService;
    this.register = this.register.bind(this);
    this.login = this.login.bind(this);
    this.refresh = this.refresh.bind(this);
    this.me = this.me.bind(this);
    this.updateFcmToken = this.updateFcmToken.bind(this);
  }

  async _findUserByIdentifier(identifier) {
    const clean = String(identifier || '').trim();
    const { User, Admin, Dosen, Mahasiswa } = this.models;

    const byUsername = await User.findOne({
      where: { username: { [Op.iLike]: clean } },
      include: PROFILE_INCLUDES,
    });
    if (byUsername) return byUsername;

    const [adminRow, dosenRow, mhsRow] = await Promise.all([
      Admin.findOne({ where: { email: { [Op.iLike]: clean } }, attributes: ['userid'] }),
      Dosen.findOne({ where: { email: { [Op.iLike]: clean } }, attributes: ['userid'] }),
      Mahasiswa.findOne({ where: { email: { [Op.iLike]: clean } }, attributes: ['userid'] }),
    ]);

    const matchedUserId = adminRow?.userid || dosenRow?.userid || mhsRow?.userid;
    if (!matchedUserId) return null;

    return User.findByPk(matchedUserId, { include: PROFILE_INCLUDES });
  }

  async _assertEmailAvailable(cleanEmail) {
    const { Admin, Dosen, Mahasiswa } = this.models;
    if (!Admin || !Dosen || !Mahasiswa) return;
    const where = { email: { [Op.iLike]: cleanEmail } };
    const [a, d, m] = await Promise.all([
      Admin.findOne({ where, attributes: ['userid'] }),
      Dosen.findOne({ where, attributes: ['userid'] }),
      Mahasiswa.findOne({ where, attributes: ['userid'] }),
    ]);
    if (a || d || m) {
      throw new AppError(409, 'Email sudah terdaftar.');
    }
  }

  _issueTokenPair(user) {
    const payload = {
      id_user: user.id_user,
      nomor_induk: user.nomor_induk,
      role: user.role,
      nama_lengkap: user.nama_lengkap,
    };
    const accessToken = typeof this.tokenService.signAccessToken === 'function'
      ? this.tokenService.signAccessToken(payload)
      : this.tokenService.sign(payload);
    const refreshToken = typeof this.tokenService.signRefreshToken === 'function'
      ? this.tokenService.signRefreshToken(payload)
      : accessToken;

    return {
      token: accessToken,
      accessToken,
      refreshToken,
      user,
    };
  }

  async register(req, res, next) {
    try {
      const { nomor_induk, username, nama_lengkap, email, password, role = USER_ROLES.MAHASISWA } = req.body || {};
      const identifier = nomor_induk || username;
      if (!identifier || !nama_lengkap || !email || !password) {
        throw new AppError(400, 'Seluruh kolom wajib harus diisi.');
      }

      const targetRole = String(role || USER_ROLES.MAHASISWA).toUpperCase();
      if (targetRole === USER_ROLES.ADMIN) {
        throw new AppError(403, 'Pendaftaran mandiri sebagai Admin tidak diizinkan.');
      }
      if (targetRole !== USER_ROLES.MAHASISWA && targetRole !== USER_ROLES.DOSEN) {
        throw new AppError(400, 'Role registrasi hanya Mahasiswa atau Dosen.');
      }

      const { nomorInduk, namaLengkap, email: cleanEmail } = assertUserFieldConstraints(targetRole, {
        nomor_induk: identifier,
        nama_lengkap,
        email,
      });
      assertValidPassword(password, 'Kata sandi');
      await this._assertEmailAvailable(cleanEmail);

      const dbStatus = toDbStatus(targetRole);
      const hashedPass = await this.passwordHasher.hash(String(password));

      const createdUserId = await this.models.sequelize.transaction(async (transaction) => {
        const createdUser = await this.models.User.create(
          { username: nomorInduk, pass: hashedPass, status: dbStatus, is_active: true },
          { transaction }
        );
        if (dbStatus === 'dosen') {
          await this.models.Dosen.create(
            { userid: createdUser.userid, nidn: nomorInduk, namadosen: namaLengkap, email: cleanEmail },
            { transaction }
          );
        } else {
          await this.models.Mahasiswa.create(
            { userid: createdUser.userid, nim: nomorInduk, namamhs: namaLengkap, email: cleanEmail },
            { transaction }
          );
        }
        return createdUser.userid;
      });

      const fullUser = await this.models.User.findByPk(createdUserId, { include: PROFILE_INCLUDES });
      return res.status(201).json(this._issueTokenPair(toUserDto(fullUser)));
    } catch (err) {
      return next(err);
    }
  }

  async login(req, res, next) {
    try {
      const { nomor_induk, username, password } = req.body || {};
      const identifier = String(nomor_induk || username || '').trim();
      const plainPassword = String(password || '').trim();

      if (!identifier || !plainPassword) {
        throw new AppError(400, 'Username dan Password wajib diisi');
      }

      const userRow = await this._findUserByIdentifier(identifier);
      if (!userRow) {
        throw new AppError(401, 'NIM/NIDN atau password salah');
      }

      const validPassword = await this.passwordHasher.compare(plainPassword, userRow.pass);
      if (!validPassword) {
        throw new AppError(401, 'NIM/NIDN atau password salah');
      }

      if (userRow.is_active === false) {
        throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
      }

      const user = toUserDto(userRow);
      return res.json(this._issueTokenPair(user));
    } catch (err) {
      return next(err);
    }
  }

  async refresh(req, res, next) {
    try {
      const rawToken = req.body?.refresh_token || req.body?.refreshToken || '';
      const cleanToken = String(rawToken).trim();
      if (!cleanToken) {
        throw new AppError(400, 'Refresh token wajib diisi.');
      }

      let decoded;
      try {
        decoded = this.tokenService.verifyRefreshToken(cleanToken);
      } catch (_err) {
        throw new AppError(401, 'Refresh token tidak valid atau sudah kedaluwarsa.');
      }

      const userRow = await this.models.User.findByPk(decoded.id_user, { include: PROFILE_INCLUDES });
      if (!userRow) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      if (userRow.is_active === false) {
        throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
      }

      return res.json(this._issueTokenPair(toUserDto(userRow)));
    } catch (err) {
      return next(err);
    }
  }

  async me(req, res, next) {
    try {
      const userRow = await this.models.User.findByPk(req.user.id_user, {
        include: PROFILE_INCLUDES,
      });
      if (!userRow) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      if (userRow.is_active === false) {
        throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
      }
      return res.json(toUserDto(userRow));
    } catch (err) {
      return next(err);
    }
  }

  async updateFcmToken(req, res, next) {
    try {
      const { fcm_token } = req.body || {};
      const cleanToken = fcm_token ? String(fcm_token).trim() : '';
      if (!cleanToken) {
        throw new AppError(400, 'Token FCM wajib diisi.');
      }
      if (cleanToken.length > 255) {
        throw new AppError(400, 'Token FCM maksimal 255 karakter.');
      }

      const userRow = await this.models.User.findByPk(req.user.id_user);
      if (!userRow) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }

      if (userRow.status === 'mhs') {
        await this.models.Mahasiswa.update(
          { fcm_token: cleanToken },
          { where: { userid: userRow.userid } }
        );
      }

      return res.json({ message: 'Token FCM berhasil diperbarui.' });
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = AuthController;
