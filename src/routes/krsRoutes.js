const express = require('express');
const { USER_ROLES } = require('../utils/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createKrsRouter({ krsController, authenticateToken }) {
  const router = express.Router();

  router.get('/', authenticateToken, krsController.list);
  router.get('/:id', authenticateToken, krsController.detail);
  router.post('/', authenticateToken, requireRole(USER_ROLES.ADMIN), krsController.create);
  router.put('/:id', authenticateToken, requireRole(USER_ROLES.ADMIN), krsController.update);
  router.delete('/:id', authenticateToken, requireRole(USER_ROLES.ADMIN), krsController.remove);

  return router;
}

module.exports = createKrsRouter;
