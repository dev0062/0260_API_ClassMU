const crypto = require('node:crypto');

/**
 * Menghasilkan tanda tangan singkat (16 hex SHA-256) dari hash password di DB
 * agar seluruh JWT access/refresh token lama otomatis hangus saat kata sandi direset.
 */
function computePasswordSig(passwordHash) {
  if (!passwordHash || typeof passwordHash !== 'string') return null;
  return crypto.createHash('sha256').update(passwordHash).digest('hex').slice(0, 16);
}

module.exports = { computePasswordSig };
