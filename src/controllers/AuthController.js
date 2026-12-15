const { Op } = require('sequelize');
const AppError = require('../utils/AppError');
const { toUserDto } = require('../utils/dtoMapper');

const PROFILE_INCLUDES = [
  { association: 'adminProfile', required: false },
  { association: 'dosenProfile', required: false },
  { association: 'mahasiswaProfile', required: false },
];

/**
 * Controller Autentikasi, Profil Aktif, & Token FCM (Model: User, Admin, Dosen, Mahasiswa).
 */
class AuthController {
  constructor({ models, passwordHasher, tokenService }) {
    this.models = models;
    this.passwordHasher = passwordHasher;
    this.tokenService = tokenService;
    this.login = this.login.bind(this);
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

      const user = toUserDto(userRow);
      const token = this.tokenService.sign({
        id_user: user.id_user,
        nomor_induk: user.nomor_induk,
        role: user.role,
        nama_lengkap: user.nama_lengkap,
      });

      return res.json({ token, user });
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
