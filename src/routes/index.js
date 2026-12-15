const express = require('express');
const createHealthRouter = require('./healthRoutes');
const createAuthRouter = require('./authRoutes');
const createUserRouter = require('./userRoutes');
const createCourseRouter = require('./courseRoutes');
const createBroadcastRouter = require('./broadcastRoutes');

/**
 * Router utama Express.js -> Middleware -> Controller.
 */
function createApiRouter(deps) {
  const router = express.Router();
  router.use('/health', createHealthRouter(deps));
  router.use('/auth', createAuthRouter(deps));
  router.use('/users', createUserRouter(deps));
  router.use('/courses', createCourseRouter(deps));
  router.use('/broadcasts', createBroadcastRouter(deps));
  return router;
}

module.exports = createApiRouter;
