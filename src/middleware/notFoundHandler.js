const AppError = require('../utils/AppError');

/**
 * Middleware penanganan endpoint tidak ditemukan (404 JSON).
 */
function notFoundHandler(req, _res, next) {
  next(new AppError(404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`));
}

module.exports = notFoundHandler;
