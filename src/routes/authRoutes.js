const express = require('express');

function createAuthRouter({ authController, authenticateToken }) {
  const router = express.Router();
  router.post('/login', authController.login);
  router.get('/me', authenticateToken, authController.me);
  router.put('/fcm-token', authenticateToken, authController.updateFcmToken);
  return router;
}

module.exports = createAuthRouter;
