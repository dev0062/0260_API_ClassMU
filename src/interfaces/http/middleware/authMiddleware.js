const AppError = require('../../../domain/errors/AppError');

/**
 * Factory middleware autentikasi JWT Bearer (SRS 4.4) & RBAC (SRS 2.5 & 5.3).
 */
function createAuthenticateToken(tokenService) {
  return function authenticateToken(req, _res, next) {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

    if (!token) {
      return next(new AppError(401, 'Token autentikasi tidak ditemukan.'));
    }

    try {
      req.user = tokenService.verify(token);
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
