const express = require('express');
const { USER_ROLES } = require('../../../domain/constants/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createUserRouter({ userController, authenticateToken }) {
  const router = express.Router();

  // Seluruh endpoint /api/users hanya untuk ADMIN (REQ-ADM-1..5)
  router.use(authenticateToken, requireRole(USER_ROLES.ADMIN));

  router.get('/', userController.list);
  router.post('/', userController.create);
  router.put('/:id', userController.update);
  router.post('/:id/reset-password', userController.resetPassword);
  router.delete('/:id', userController.remove);

  return router;
}

module.exports = createUserRouter;
