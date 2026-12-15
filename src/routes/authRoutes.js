const express = require('express');

function createAuthRouter({ authController, authenticateToken }) {
  const router = express.Router();
  router.post('/register', authController.register);
  router.post('/login', authController.login);
  router.post('/refresh', authController.refresh);
  router.get('/me', authenticateToken, authController.me);
  router.put('/fcm-token', authenticateToken, authController.updateFcmToken);
  return router;
}

module.exports = createAuthRouter;
