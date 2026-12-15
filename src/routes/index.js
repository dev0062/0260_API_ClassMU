const express = require('express');
const createHealthRouter = require('./healthRoutes');
const createAuthRouter = require('./authRoutes');
const createUserRouter = require('./userRoutes');
const createCourseRouter = require('./courseRoutes');
const createKrsRouter = require('./krsRoutes');
const createBroadcastRouter = require('./broadcastRoutes');
const createUploadRouter = require('./uploadRoutes');
const createEventRouter = require('./eventRoutes');

/**
 * Router utama Express.js -> Middleware -> Controller.
 */
function createApiRouter(deps) {
  const router = express.Router();
  router.use('/health', createHealthRouter(deps));
  router.use('/auth', createAuthRouter(deps));
  router.use('/users', createUserRouter(deps));
  router.use('/courses', createCourseRouter(deps));
  router.use('/krs', createKrsRouter(deps));
  router.use('/broadcasts', createBroadcastRouter(deps));
  router.use('/uploads', createUploadRouter(deps));
  if (deps.realtimeHub) {
    router.use('/events', createEventRouter(deps));
  }
  return router;
}

module.exports = createApiRouter;
