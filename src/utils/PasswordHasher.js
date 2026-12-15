const bcrypt = require('bcryptjs');

/**
 * Adapter Infrastructure untuk enkripsi satu arah kata sandi (SRS 5.3).
 */
class PasswordHasher {
  constructor(saltRounds = 10) {
    this.saltRounds = saltRounds;
  }

  async hash(plainPassword) {
    return bcrypt.hash(plainPassword, this.saltRounds);
  }

  async compare(plainPassword, passwordHash) {
    return bcrypt.compare(plainPassword, passwordHash);
  }
}

module.exports = PasswordHasher;
