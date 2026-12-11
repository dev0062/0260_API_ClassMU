const AppError = require('../../../domain/errors/AppError');

/**
 * Middleware 404 untuk endpoint yang tidak terdaftar pada REST API ClassMU.
 */
function notFoundHandler(req, _res, next) {
  return next(new AppError(404, `Endpoint ${req.method} ${req.originalUrl} tidak ditemukan.`));
}

module.exports = notFoundHandler;
