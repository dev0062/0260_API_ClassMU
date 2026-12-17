require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const { initModels } = require('./models');
const PasswordHasher = require('./utils/PasswordHasher');
const JwtTokenService = require('./utils/JwtTokenService');
const ConsoleNotificationService = require('./utils/ConsoleNotificationService');
const RealtimeHub = require('./utils/realtimeHub');
const ReactionStore = require('./utils/reactionStore');
const { createAuthenticateToken } = require('./middleware/authMiddleware');
const notFoundHandler = require('./middleware/notFoundHandler');
const errorHandler = require('./middleware/errorHandler');

const HealthController = require('./controllers/HealthController');
const AuthController = require('./controllers/AuthController');
const UserController = require('./controllers/UserController');
const CourseController = require('./controllers/CourseController');
const KrsController = require('./controllers/KrsController');
const BroadcastController = require('./controllers/BroadcastController');
const UploadController = require('./controllers/UploadController');
const createApiRouter = require('./routes');

/**
 * Bootstrap Express.js (Vercel Serverless & Lokal):
 * Routes -> Middleware -> Controller -> Model / ORM (Sequelize PostgreSQL).
 */
function createApp({ sequelize } = {}) {
  const app = express();
  const models = initModels(sequelize);

  const passwordHasher = new PasswordHasher();
  const tokenService = new JwtTokenService();
  const notificationService = new ConsoleNotificationService({ models });
  const realtimeHub = new RealtimeHub();
  const reactionStore = new ReactionStore();
  const authenticateToken = createAuthenticateToken(tokenService, { models });

  const controllers = {
    authenticateToken,
    realtimeHub,
    healthController: new HealthController({ sequelize: models.sequelize }),
    authController: new AuthController({ models, passwordHasher, tokenService, realtimeHub }),
    userController: new UserController({ models, passwordHasher, realtimeHub }),
    courseController: new CourseController({ models, realtimeHub }),
    krsController: new KrsController({ models, realtimeHub }),
    broadcastController: new BroadcastController({ models, notificationService, realtimeHub, reactionStore }),
    uploadController: new UploadController(),
  };

  app.use(cors());
  app.use(express.json());
  app.use(morgan('dev'));

  app.get('/', (_req, res) => {
    res.json({
      service: 'ClassMU API (Express.js — Vercel)',
      status: 'ok',
    });
  });

  app.use('/api', createApiRouter(controllers));
  app.use(notFoundHandler);
  app.use(errorHandler);

  app.locals.sequelize = models.sequelize;
  return app;
}

module.exports = { createApp };
