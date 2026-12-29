const multer = require('multer');
const AppError = require('../utils/AppError');

/**
 * Centralized Express Error Handler (AppError, Multer, Sequelize ORM, & PostgreSQL Trigger).
 */
function errorHandler(err, _req, res, _next) {
  if (err instanceof AppError) {
    return res.status(err.statusCode).json({ message: err.message });
  }

  if (err instanceof multer.MulterError) {
    if (err.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({ message: 'Ukuran gambar lampiran maksimal 2 MB.' });
    }
    return res.status(400).json({ message: `Gagal mengunggah file: ${err.message}` });
  }

  const pgCode = err?.original?.code || err?.parent?.code || err?.code;
  if (err?.name === 'SequelizeUniqueConstraintError' || pgCode === '23505') {
    return res.status(409).json({ message: 'Data sudah terdaftar (duplikat username, NIM/NIDN, atau email).' });
  }
  if (err?.name === 'SequelizeForeignKeyConstraintError' || pgCode === '23503' || pgCode === '23001') {
    return res.status(400).json({ message: 'Data tidak dapat diubah/dihapus karena masih berelasi di database.' });
  }
  if (pgCode === 'P0001' || pgCode === '23514' || pgCode === '22001') {
    return res.status(400).json({ message: err?.original?.message || err.message });
  }

  console.error('Unhandled API error:', err);
  return res.status(500).json({ message: 'Terjadi kesalahan pada server.' });
}

module.exports = errorHandler;
