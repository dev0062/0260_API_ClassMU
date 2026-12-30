const { Op, QueryTypes } = require('sequelize');
const AppError = require('../utils/AppError');
const { USER_ROLES } = require('../utils/srsRules');
const {
  isValidEmail,
  isValidAnyUmyEmail,
  assertValidPassword,
  assertUserFieldConstraints,
} = require('../utils/srsValidators');
const { computePasswordSig } = require('../utils/passwordSig');
const { toApiRole, toDbStatus, toUserDto } = require('../utils/dtoMapper');

const MAX_LOGIN_ATTEMPTS = 5;
const LOGIN_LOCK_WINDOW_MS = 5 * 60 * 1000;

const PROFILE_INCLUDES = [
  { association: 'adminProfile', required: false },
  { association: 'dosenProfile', required: false },
  { association: 'mahasiswaProfile', required: false },
];

/**
 * Controller Autentikasi: Login by Email UMY (via View v_ringkasan_user),
 * Register (memakai sp_tambah_dosen untuk Dosen), Refresh Token, Profil Aktif, & Token FCM.
 */
class AuthController {
  constructor({ models, passwordHasher, tokenService }) {
    this.models = models;
    this.passwordHasher = passwordHasher;
    this.tokenService = tokenService;
    this._loginAttempts = new Map();
    this.register = this.register.bind(this);
    this.login = this.login.bind(this);
    this.refresh = this.refresh.bind(this);
    this.me = this.me.bind(this);
    this.updateFcmToken = this.updateFcmToken.bind(this);
    this.clearFcmToken = this.clearFcmToken.bind(this);
  }

  _hasRawQuery() {
    return typeof this.models?.sequelize?.query === 'function';
  }

  async _findUserByEmail(email) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const { User, Admin, Dosen, Mahasiswa } = this.models;

    if (this._hasRawQuery()) {
      const summaryRows = await this.models.sequelize.query(
        'SELECT username, status, is_active, nomor_induk, nama_lengkap, email FROM v_ringkasan_user WHERE LOWER(email) = :email LIMIT 1',
        { replacements: { email: cleanEmail }, type: QueryTypes.SELECT }
      );
      if (summaryRows.length === 0) return null;
      const summary = summaryRows[0];
      const userAuth = await User.findByPk(summary.username);
      if (!userAuth) return null;

      return {
        username: summary.username,
        pass: userAuth.pass,
        status: summary.status,
        is_active: summary.is_active,
        dto: {
          id_user: String(summary.username),
          nomor_induk: String(summary.nomor_induk || summary.username),
          nama_lengkap: String(summary.nama_lengkap || summary.username),
          email: String(summary.email || ''),
          role: toApiRole(summary.status),
          prodi: '',
          is_active: Boolean(summary.is_active),
          created_at: '',
          updated_at: '',
        },
      };
    }

    const [adminRow, dosenRow, mhsRow] = await Promise.all([
      Admin?.findOne ? Admin.findOne({ where: { email: { [Op.iLike]: cleanEmail } }, attributes: ['username'] }) : null,
      Dosen?.findOne ? Dosen.findOne({ where: { email: { [Op.iLike]: cleanEmail } }, attributes: ['username'] }) : null,
      Mahasiswa?.findOne ? Mahasiswa.findOne({ where: { email: { [Op.iLike]: cleanEmail } }, attributes: ['username'] }) : null,
    ]);

    const matchedUsername = adminRow?.username || dosenRow?.username || mhsRow?.username;
    if (!matchedUsername) return null;

    const userRow = await User.findByPk(matchedUsername, { include: PROFILE_INCLUDES });
    if (!userRow) return null;
    return {
      username: userRow.username,
      pass: userRow.pass,
      status: userRow.status,
      is_active: userRow.is_active,
      dto: toUserDto(userRow),
    };
  }

  async _findUserDtoByUsername(username) {
    if (this._hasRawQuery()) {
      const rows = await this.models.sequelize.query(
        'SELECT username, status, is_active, nomor_induk, nama_lengkap, email FROM v_ringkasan_user WHERE username = :username LIMIT 1',
        { replacements: { username: String(username) }, type: QueryTypes.SELECT }
      );
      if (rows.length === 0) return null;
      const r = rows[0];
      return {
        id_user: String(r.username),
        nomor_induk: String(r.nomor_induk || r.username),
        nama_lengkap: String(r.nama_lengkap || r.username),
        email: String(r.email || ''),
        role: toApiRole(r.status),
        prodi: '',
        is_active: Boolean(r.is_active),
        created_at: '',
        updated_at: '',
      };
    }
    const row = await this.models.User.findByPk(username, { include: PROFILE_INCLUDES });
    return row ? toUserDto(row) : null;
  }

  async _assertEmailAvailable(cleanEmail) {
    if (this._hasRawQuery()) {
      const existing = await this.models.sequelize.query(
        'SELECT username FROM v_ringkasan_user WHERE LOWER(email) = :email LIMIT 1',
        { replacements: { email: cleanEmail }, type: QueryTypes.SELECT }
      );
      if (existing.length > 0) {
        throw new AppError(409, 'Email sudah terdaftar.');
      }
      return;
    }

    const { Admin, Dosen, Mahasiswa } = this.models;
    if (!Admin || !Dosen || !Mahasiswa) return;
    const where = { email: { [Op.iLike]: cleanEmail } };
    const [a, d, m] = await Promise.all([
      Admin.findOne({ where, attributes: ['username'] }),
      Dosen.findOne({ where, attributes: ['username'] }),
      Mahasiswa.findOne({ where, attributes: ['username'] }),
    ]);
    if (a || d || m) {
      throw new AppError(409, 'Email sudah terdaftar.');
    }
  }

  _loginRateKey(req, emailLower) {
    const ip = String(req?.ip || req?.socket?.remoteAddress || 'local');
    return `${ip}::${emailLower}`;
  }

  _assertNotRateLimited(key) {
    const now = Date.now();
    const record = this._loginAttempts.get(key);
    if (!record) return;
    if (now - record.firstAt > LOGIN_LOCK_WINDOW_MS) {
      this._loginAttempts.delete(key);
      return;
    }
    if (record.count >= MAX_LOGIN_ATTEMPTS) {
      throw new AppError(429, 'Terlalu banyak percobaan login gagal. Coba lagi dalam beberapa menit.');
    }
  }

  _recordFailedLogin(key) {
    const now = Date.now();
    const existing = this._loginAttempts.get(key);
    if (!existing || now - existing.firstAt > LOGIN_LOCK_WINDOW_MS) {
      this._loginAttempts.set(key, { count: 1, firstAt: now });
      return;
    }
    existing.count += 1;
  }

  _clearFailedLogin(key) {
    this._loginAttempts.delete(key);
  }

  _issueTokenPair(user, passwordHash = null) {
    const pwdSig = computePasswordSig(passwordHash);
    const payload = {
      id_user: user.id_user,
      nomor_induk: user.nomor_induk,
      email: user.email,
      role: user.role,
      nama_lengkap: user.nama_lengkap,
      ...(pwdSig ? { pwdSig } : {}),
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
      const cleanPassword = assertValidPassword(password, 'Kata sandi');
      await this._assertEmailAvailable(cleanEmail);

      const dbStatus = toDbStatus(targetRole);
      const hashedPass = await this.passwordHasher.hash(cleanPassword);
      const cleanUsername = String(username || nomorInduk).trim();

      if (dbStatus === 'dosen' && this._hasRawQuery()) {
        await this.models.sequelize.query(
          'CALL sp_tambah_dosen(:username, :pass, :nidn, :namadosen, :email)',
          {
            replacements: {
              username: cleanUsername,
              pass: hashedPass,
              nidn: nomorInduk,
              namadosen: namaLengkap,
              email: cleanEmail,
            },
          }
        );
      } else if (dbStatus === 'mhs' && this._hasRawQuery()) {
        await this.models.sequelize.query(
          'CALL sp_tambah_mahasiswa(:username, :pass, :nim, :namamhs, :email)',
          {
            replacements: {
              username: cleanUsername,
              pass: hashedPass,
              nim: nomorInduk,
              namamhs: namaLengkap,
              email: cleanEmail,
            },
          }
        );
      } else {
        await this.models.sequelize.transaction(async (transaction) => {
          await this.models.User.create(
            { username: cleanUsername, pass: hashedPass, status: dbStatus, is_active: true },
            { transaction }
          );
          if (dbStatus === 'dosen') {
            await this.models.Dosen.create(
              { nidn: nomorInduk, username: cleanUsername, namadosen: namaLengkap, email: cleanEmail },
              { transaction }
            );
          } else {
            await this.models.Mahasiswa.create(
              { nim: nomorInduk, username: cleanUsername, namamhs: namaLengkap, email: cleanEmail },
              { transaction }
            );
          }
        });
      }

      const dto = await this._findUserDtoByUsername(cleanUsername);
      return res.status(201).json(this._issueTokenPair(dto, hashedPass));
    } catch (err) {
      return next(err);
    }
  }

  async login(req, res, next) {
    try {
      const { email, nomor_induk, username, password } = req.body || {};
      const emailInput = String(email || nomor_induk || username || '').trim();
      const plainPassword = String(password || '').trim();

      if (!emailInput || !plainPassword) {
        throw new AppError(400, 'Email dan Password wajib diisi');
      }
      if (!isValidEmail(emailInput) || !isValidAnyUmyEmail(emailInput)) {
        throw new AppError(400, 'Gunakan alamat email kampus UMY (@umy.ac.id atau @mail.umy.ac.id).');
      }

      const rateKey = this._loginRateKey(req, emailInput.toLowerCase());
      this._assertNotRateLimited(rateKey);

      const matched = await this._findUserByEmail(emailInput);
      if (!matched) {
        this._recordFailedLogin(rateKey);
        throw new AppError(401, 'Email atau password salah');
      }

      const validPassword = await this.passwordHasher.compare(plainPassword, matched.pass);
      if (!validPassword) {
        this._recordFailedLogin(rateKey);
        throw new AppError(401, 'Email atau password salah');
      }

      if (matched.is_active === false) {
        throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
      }

      this._clearFailedLogin(rateKey);
      return res.json(this._issueTokenPair(matched.dto, matched.pass));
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

      const [dto, userAuth] = await Promise.all([
        this._findUserDtoByUsername(decoded.id_user),
        this.models.User?.findByPk
          ? this.models.User.findByPk(decoded.id_user, { attributes: ['username', 'pass', 'is_active'] })
          : null,
      ]);
      if (!dto) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      if (dto.is_active === false || userAuth?.is_active === false) {
        throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
      }
      if (decoded.pwdSig && userAuth?.pass && decoded.pwdSig !== computePasswordSig(userAuth.pass)) {
        throw new AppError(401, 'Sesi berakhir karena kata sandi berubah. Silakan masuk ulang.');
      }

      return res.json(this._issueTokenPair(dto, userAuth?.pass || null));
    } catch (err) {
      return next(err);
    }
  }

  async me(req, res, next) {
    try {
      const dto = await this._findUserDtoByUsername(req.user.id_user);
      if (!dto) {
        throw new AppError(404, 'Pengguna tidak ditemukan.');
      }
      if (dto.is_active === false) {
        throw new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.');
      }
      return res.json(dto);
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
          { where: { username: userRow.username } }
        );
      }

      return res.json({ message: 'Token FCM berhasil diperbarui.' });
    } catch (err) {
      return next(err);
    }
  }

  async clearFcmToken(req, res, next) {
    try {
      const userRow = await this.models.User.findByPk(req.user.id_user);
      if (userRow?.status === 'mhs') {
        await this.models.Mahasiswa.update(
          { fcm_token: null },
          { where: { username: userRow.username } }
        );
      }
      return res.status(204).send();
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = AuthController;
