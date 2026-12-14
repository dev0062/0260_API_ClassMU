const express = require('express');
const { USER_ROLES } = require('../../../domain/constants/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createBroadcastRouter({ broadcastController, authenticateToken }) {
  const router = express.Router();

  // GET /api/broadcasts & /api/broadcasts/:id (Hanya Mahasiswa & Dosen — Admin tidak punya akses sesuai SRS 2.5)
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

  // CRUD Broadcast khusus DOSEN (REQ-DSN-1..5)
  router.post('/', authenticateToken, requireRole(USER_ROLES.DOSEN), broadcastController.create);
  router.put('/:id', authenticateToken, requireRole(USER_ROLES.DOSEN), broadcastController.update);
  router.delete('/:id', authenticateToken, requireRole(USER_ROLES.DOSEN), broadcastController.remove);

  // Pencatatan status baca khusus MAHASISWA (REQ-MHS-2)
  router.post(
    '/:id/read',
    authenticateToken,
    requireRole(USER_ROLES.MAHASISWA),
    broadcastController.markRead
  );

  return router;
}

module.exports = createBroadcastRouter;
