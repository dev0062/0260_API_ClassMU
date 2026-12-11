const AppError = require('../../../domain/errors/AppError');

/**
 * Centralized Express Error Handler untuk Domain/Application AppError dan error server tak terduga.
 */
function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  console.error('Unhandled API error:', err);
  return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
}

module.exports = errorHandler;
