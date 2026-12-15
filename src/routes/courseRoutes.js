const express = require('express');
const { USER_ROLES } = require('../utils/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createCourseRouter({ courseController, authenticateToken }) {
  const router = express.Router();

  // CRUDS Mata Kuliah: Read & Search untuk semua role; Create/Update/Delete untuk ADMIN
  router.get('/', authenticateToken, courseController.list);
  router.get('/:id', authenticateToken, courseController.detail);
  router.post('/', authenticateToken, requireRole(USER_ROLES.ADMIN), courseController.create);
  router.put('/:id', authenticateToken, requireRole(USER_ROLES.ADMIN), courseController.update);
  router.delete('/:id', authenticateToken, requireRole(USER_ROLES.ADMIN), courseController.remove);

  return router;
}

module.exports = createCourseRouter;
