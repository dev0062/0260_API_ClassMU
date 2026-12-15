const fs = require('node:fs');
const path = require('node:path');
const AppError = require('../utils/AppError');
const { UPLOAD_DIR } = require('../middleware/uploadMiddleware');

/**
 * Controller File Upload & Akses Gambar Lampiran Broadcast (<= 2 MB via Multer).
 */
class UploadController {
  constructor() {
    this.upload = this.upload.bind(this);
    this.getFile = this.getFile.bind(this);
  }

  async upload(req, res, next) {
    try {
      if (!req.file) {
        throw new AppError(400, 'File gambar wajib disertakan.');
      }

      const filename = req.file.filename || `${Date.now()}-${req.file.originalname}`;
      const url = req.file.filename
        ? `/api/uploads/${req.file.filename}`
        : `data:${req.file.mimetype};base64,${req.file.buffer.toString('base64')}`;

      return res.status(201).json({
        url,
        filename,
        original_name: req.file.originalname,
        mimetype: req.file.mimetype,
        size: req.file.size,
      });
    } catch (err) {
      return next(err);
    }
  }

  async getFile(req, res, next) {
    try {
      const safeName = path.basename(String(req.params.filename || ''));
      if (!safeName || safeName.includes('..')) {
        throw new AppError(400, 'Nama file tidak valid.');
      }
      const targetPath = path.join(UPLOAD_DIR, safeName);
      if (!fs.existsSync(targetPath)) {
        throw new AppError(404, 'File gambar tidak ditemukan.');
      }
      return res.sendFile(targetPath);
    } catch (err) {
      return next(err);
    }
  }
}

module.exports = UploadController;
