const express = require('express');

function createAuthRouter({ authController }) {
  const router = express.Router();
  router.post('/login', authController.login);
  return router;
}

module.exports = createAuthRouter;
