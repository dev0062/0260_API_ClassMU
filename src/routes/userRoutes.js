const express = require('express');
const { USER_ROLES } = require('../utils/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createUserRouter({ userController, authenticateToken }) {
  const router = express.Router();

  // Seluruh endpoint /api/users hanya untuk ADMIN (REQ-ADM-1..5)
  router.use(authenticateToken, requireRole(USER_ROLES.ADMIN));

  router.get('/', userController.list);
  router.post('/import-csv', userController.importCsv);
  router.get('/:id', userController.detail);
  router.post('/', userController.create);
  router.put('/:id', userController.update);
  router.patch('/:id/status', userController.toggleStatus);
  router.post('/:id/reset-password', userController.resetPassword);
  router.delete('/:id', userController.remove);

  return router;
}

module.exports = createUserRouter;
