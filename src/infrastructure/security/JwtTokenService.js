const jwt = require('jsonwebtoken');

/**
 * Adapter Infrastructure untuk pembuatan & verifikasi JWT Bearer (SRS 4.4).
 */
class JwtTokenService {
  constructor(
    secret = process.env.JWT_SECRET || 'classmu_dev_secret',
    expiresIn = process.env.JWT_EXPIRES_IN || '7d'
  ) {
    this.secret = secret;
    this.expiresIn = expiresIn;
  }

  sign(payload) {
    return jwt.sign(payload, this.secret, { expiresIn: this.expiresIn });
  }

  verify(token) {
    return jwt.verify(token, this.secret);
  }
}

module.exports = JwtTokenService;
