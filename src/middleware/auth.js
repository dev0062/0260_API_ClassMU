const jwt = require('jsonwebtoken');

/**
 * Middleware autentikasi JWT (SRS 4.4: Authorization: Bearer <JWT_TOKEN>)
 */
function authenticateToken(req, res, next) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7) : null;

  if (!token) {
    return res.status(401).json({ message: 'Token autentikasi tidak ditemukan.' });
  }

  try {
    const payload = jwt.verify(token, process.env.JWT_SECRET || 'classmu_dev_secret');
    req.user = payload;
    return next();
  } catch (err) {
    return res.status(401).json({ message: 'Token tidak valid atau sudah kedaluwarsa.' });
  }
}

/**
 * Middleware RBAC (SRS 2.5 & 5.3: Validasi Hak Akses di sisi server)
 */
function requireRole(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      return res.status(403).json({ message: 'Anda tidak memiliki hak akses untuk fitur ini.' });
    }
    return next();
  };
}

module.exports = {
  authenticateToken,
  requireRole,
};
