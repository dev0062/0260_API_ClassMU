const express = require('express');
const { USER_ROLES } = require('../utils/srsRules');
const { requireRole } = require('../middleware/authMiddleware');

function createAuthRouter({ authController, authenticateToken }) {
  const router = express.Router();
  router.post('/register', authenticateToken, requireRole(USER_ROLES.ADMIN), authController.register);
  router.post('/login', authController.login);
  router.post('/refresh', authController.refresh);
  router.get('/me', authenticateToken, authController.me);
  router.put('/fcm-token', authenticateToken, authController.updateFcmToken);
  router.delete('/fcm-token', authenticateToken, authController.clearFcmToken);
  return router;
}

module.exports = createAuthRouter;
