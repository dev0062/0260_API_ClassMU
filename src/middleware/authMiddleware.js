const AppError = require('../utils/AppError');

/**
 * Middleware autentikasi JWT Bearer (SRS 4.4) & pembatasan hak akses RBAC (SRS 2.5 & 5.3).
 * Juga memverifikasi status aktif pengguna di database agar akun yang baru dinonaktifkan
 * Admin langsung tertolak meski token JWT belum kedaluwarsa.
 */
function createAuthenticateToken(tokenService, { models = null } = {}) {
  return async function authenticateToken(req, _res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      return next(new AppError(401, 'Token autentikasi tidak ditemukan.'));
    }

    try {
      const decoded = tokenService.verify(token);
      if (models?.User?.findByPk) {
        const userRow = await models.User.findByPk(decoded.id_user, {
          attributes: ['username', 'status', 'is_active'],
        });
        if (!userRow) {
          return next(new AppError(401, 'Sesi tidak valid. Pengguna tidak ditemukan.'));
        }
        if (userRow.is_active === false) {
          return next(new AppError(403, 'Akun Anda dinonaktifkan, hubungi Admin.'));
        }
      }
      req.user = decoded;
      return next();
    } catch (_err) {
      return next(new AppError(401, 'Token tidak valid atau sudah kedaluwarsa.'));
    }
  };
}

function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return next(new AppError(403, 'Anda tidak memiliki hak akses untuk fitur ini.'));
    }
    return next();
  };
}

module.exports = {
  createAuthenticateToken,
  requireRole,
};
