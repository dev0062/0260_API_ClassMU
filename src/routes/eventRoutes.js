const express = require('express');

function createEventRouter({ realtimeHub, authenticateToken }) {
  const router = express.Router();

  router.get('/', authenticateToken, (req, res) => {
    realtimeHub.subscribe(req, res);
  });

  return router;
}

module.exports = createEventRouter;
