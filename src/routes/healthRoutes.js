const express = require('express');

function createHealthRouter({ healthController }) {
  const router = express.Router();
  router.get('/', healthController.check);
  return router;
}

module.exports = createHealthRouter;
