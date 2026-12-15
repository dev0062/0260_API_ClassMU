const express = require('express');
const { USER_ROLES } = require('../utils/srsRules');
const { requireRole } = require('../middleware/authMiddleware');
const { uploadImage } = require('../middleware/uploadMiddleware');

function optionalImageUpload(req, res, next) {
  if (req.is('multipart/form-data')) {
    return uploadImage.single('file')(req, res, next);
  }
  return next();
}

function createBroadcastRouter({ broadcastController, authenticateToken }) {
  const router = express.Router();

  // GET /api/broadcasts & /api/broadcasts/:id (Mahasiswa & Dosen — Admin diblokir SRS 2.5)
  router.get(
    '/',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA, USER_ROLES.DOSEN),
    broadcastController.list
  );
  router.get(
    '/:id',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA, USER_ROLES.DOSEN),
    broadcastController.detail
  );

  // CRUD Broadcast khusus DOSEN (REQ-DSN-1..5, mendukung JSON maupun multipart/form-data <= 2 MB)
  router.post(
    '/',
    authenticateToken,
    requireRole(USER_ROLES.DOSEN),
    optionalImageUpload,
    broadcastController.create
  );
  router.put(
    '/:id',
    authenticateToken,
    requireRole(USER_ROLES.DOSEN),
    optionalImageUpload,
    broadcastController.update
  );
  router.delete('/', authenticateToken, requireRole(USER_ROLES.DOSEN), (_req, res) =>
    res.status(400).json({ message: 'ID broadcast wajib disertakan.' })
  );
  router.delete('/:id', authenticateToken, requireRole(USER_ROLES.DOSEN), broadcastController.remove);

  // Pencatatan status baca & reaksi emoji 1-pilihan (SRS v0.2)
  router.post(
    '/:id/read',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA),
    broadcastController.markRead
  );
  router.get(
    '/:id/reactions',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA, USER_ROLES.DOSEN),
    broadcastController.listReactions
  );
  router.post(
    '/:id/reaction',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA),
    broadcastController.toggleReaction
  );
  router.delete(
    '/:id/reaction',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA),
    broadcastController.removeReaction
  );

  return router;
}

module.exports = createBroadcastRouter;
