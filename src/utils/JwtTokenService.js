const jwt = require('jsonwebtoken');

/**
 * Adapter Infrastructure untuk pembuatan & verifikasi JWT Bearer (SRS 4.4).
 * Secret wajib dikonfigurasi melalui variabel lingkungan JWT_SECRET (tanpa hardcode).
 */
class JwtTokenService {
  constructor(
    secret = process.env.JWT_SECRET,
    expiresIn = process.env.JWT_EXPIRES_IN || '7d'
  ) {
    this.secret = secret;
    this.expiresIn = expiresIn;
  }

  _requireSecret() {
    if (!this.secret || !String(this.secret).trim()) {
      throw new Error('JWT_SECRET wajib dikonfigurasi di file .env sebelum menjalankan API.');
    }
    return this.secret;
  }

  sign(payload) {
    return jwt.sign(payload, this._requireSecret(), { expiresIn: this.expiresIn });
  }

  verify(token) {
    return jwt.verify(token, this._requireSecret());
  }
}

module.exports = JwtTokenService;
