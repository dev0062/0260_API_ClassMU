const jwt = require('jsonwebtoken');

/**
 * Adapter Infrastructure untuk pembuatan & verifikasi JWT Access Token & Refresh Token (SRS 4.4 & Slide 14).
 * Secret wajib dikonfigurasi melalui variabel lingkungan JWT_SECRET (tanpa hardcode).
 */
class JwtTokenService {
  constructor(
    secret = process.env.JWT_SECRET,
    expiresIn = process.env.JWT_EXPIRES_IN || '7d',
    refreshSecret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET,
    refreshExpiresIn = process.env.JWT_REFRESH_EXPIRES_IN || '30d'
  ) {
    this.secret = secret;
    this.expiresIn = expiresIn;
    this.refreshSecret = refreshSecret;
    this.refreshExpiresIn = refreshExpiresIn;
  }

  _requireSecret() {
    if (!this.secret || !String(this.secret).trim()) {
      throw new Error('JWT_SECRET wajib dikonfigurasi di file .env sebelum menjalankan API.');
    }
    return this.secret;
  }

  _requireRefreshSecret() {
    const key = this.refreshSecret || this.secret;
    if (!key || !String(key).trim()) {
      throw new Error('JWT_SECRET wajib dikonfigurasi di file .env sebelum menjalankan API.');
    }
    return key;
  }

  sign(payload) {
    return this.signAccessToken(payload);
  }

  signAccessToken(payload) {
    return jwt.sign({ ...payload, tokenType: 'access' }, this._requireSecret(), {
      expiresIn: this.expiresIn,
    });
  }

  signRefreshToken(payload) {
    return jwt.sign(
      {
        id_user: payload.id_user,
        role: payload.role,
        ...(payload.pwdSig ? { pwdSig: payload.pwdSig } : {}),
        tokenType: 'refresh',
      },
      this._requireRefreshSecret(),
      { expiresIn: this.refreshExpiresIn }
    );
  }

  verify(token) {
    const decoded = jwt.verify(token, this._requireSecret());
    if (decoded && decoded.tokenType === 'refresh') {
      throw new Error('Refresh token tidak dapat digunakan sebagai access token.');
    }
    return decoded;
  }

  verifyRefreshToken(token) {
    const decoded = jwt.verify(token, this._requireRefreshSecret());
    if (!decoded || decoded.tokenType !== 'refresh') {
      throw new Error('Token bukan refresh token yang valid.');
    }
    return decoded;
  }
}

module.exports = JwtTokenService;
