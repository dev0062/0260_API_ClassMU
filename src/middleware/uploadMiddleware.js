const fs = require('node:fs');
const path = require('node:path');
const multer = require('multer');
const AppError = require('../utils/AppError');
const { MAX_ATTACHMENT_SIZE_BYTES } = require('../utils/srsRules');

const ALLOWED_IMAGE_MIME = new Set([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads');

function ensureUploadDir() {
  if (!fs.existsSync(UPLOAD_DIR)) {
    fs.mkdirSync(UPLOAD_DIR, { recursive: true });
  }
  return UPLOAD_DIR;
}

const storage = process.env.VERCEL
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination(_req, _file, cb) {
        cb(null, ensureUploadDir());
      },
      filename(_req, file, cb) {
        const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
        const safeBase = path
          .basename(file.originalname || 'lampiran', ext)
          .replace(/[^a-zA-Z0-9_-]/g, '_')
          .slice(0, 40);
        cb(null, `${Date.now()}-${safeBase}${ext}`);
      },
    });

const uploadImage = multer({
  storage,
  limits: {
    fileSize: MAX_ATTACHMENT_SIZE_BYTES,
  },
  fileFilter(_req, file, cb) {
    if (!ALLOWED_IMAGE_MIME.has(String(file.mimetype || '').toLowerCase())) {
      return cb(new AppError(400, 'Format file harus berupa gambar JPG, PNG, atau WEBP.'));
    }
    return cb(null, true);
  },
});

module.exports = {
  UPLOAD_DIR,
  ensureUploadDir,
  uploadImage,
};
