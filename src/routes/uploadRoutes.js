const express = require('express');
const { USER_ROLES } = require('../utils/srsRules');
const { requireRole } = require('../middleware/authMiddleware');
const { uploadImage } = require('../middleware/uploadMiddleware');

function createUploadRouter({ uploadController, authenticateToken }) {
  const router = express.Router();

  // Upload gambar lampiran <= 2 MB (khusus Dosen & Admin)
  router.post(
    '/',
    authenticateToken,
    requireRole(USER_ROLES.DOSEN, USER_ROLES.ADMIN),
    uploadImage.single('file'),
    uploadController.upload
  );

  // Akses file gambar lampiran yang tersimpan di server
  router.get('/:filename', uploadController.getFile);

  return router;
}

module.exports = createUploadRouter;
