const { createSequelizeInstance } = require('./config/database');
const { initModels } = require('./models');

const PasswordHasher = require('./utils/PasswordHasher');
const JwtTokenService = require('./utils/JwtTokenService');
const ConsoleNotificationService = require('./utils/ConsoleNotificationService');

const SequelizeUserRepository = require('./repositories/SequelizeUserRepository');
const SequelizeCourseRepository = require('./repositories/SequelizeCourseRepository');
const SequelizeBroadcastRepository = require('./repositories/SequelizeBroadcastRepository');

const LoginUseCase = require('./usecases/auth/LoginUseCase');
const GetCurrentProfileUseCase = require('./usecases/auth/GetCurrentProfileUseCase');
const UpdateFcmTokenUseCase = require('./usecases/auth/UpdateFcmTokenUseCase');
const ManageUsersUseCase = require('./usecases/users/ManageUsersUseCase');
const GetCoursesByRoleUseCase = require('./usecases/courses/GetCoursesByRoleUseCase');
const ManageBroadcastsUseCase = require('./usecases/broadcasts/ManageBroadcastsUseCase');

const AuthController = require('./controllers/AuthController');
const UserController = require('./controllers/UserController');
const CourseController = require('./controllers/CourseController');
const BroadcastController = require('./controllers/BroadcastController');
const HealthController = require('./controllers/HealthController');
const { createAuthenticateToken } = require('./middleware/authMiddleware');

/**
 * Composition Root Clean Architecture Backend ClassMU (ORM Sequelize + PostgreSQL).
 * Merakit Sequelize Models -> Repositories -> Use Cases -> Controllers & Middleware.
 */
function createContainer(sequelizeInstance = createSequelizeInstance()) {
  const models = initModels(sequelizeInstance);

  // Utilities & Adapters
  const passwordHasher = new PasswordHasher();
  const tokenService = new JwtTokenService();
  const notificationService = new ConsoleNotificationService();

  // Sequelize ORM Repositories
  const userRepository = new SequelizeUserRepository(models.User);
  const courseRepository = new SequelizeCourseRepository(models);
  const broadcastRepository = new SequelizeBroadcastRepository(models);

  // Application Use Cases
  const loginUseCase = new LoginUseCase({
    userRepository,
    passwordHasher,
    tokenService,
  });
  const getCurrentProfileUseCase = new GetCurrentProfileUseCase({
    userRepository,
  });
  const updateFcmTokenUseCase = new UpdateFcmTokenUseCase({
    userRepository,
  });
  const manageUsersUseCase = new ManageUsersUseCase({
    userRepository,
    passwordHasher,
  });
  const getCoursesByRoleUseCase = new GetCoursesByRoleUseCase({
    courseRepository,
  });
  const manageBroadcastsUseCase = new ManageBroadcastsUseCase({
    broadcastRepository,
    courseRepository,
    notificationService,
  });

  // HTTP Controllers & Middleware
  const authenticateToken = createAuthenticateToken(tokenService);
  const healthController = new HealthController({ sequelize: sequelizeInstance });
  const authController = new AuthController({
    loginUseCase,
    getCurrentProfileUseCase,
    updateFcmTokenUseCase,
  });
  const userController = new UserController({ manageUsersUseCase });
  const courseController = new CourseController({ getCoursesByRoleUseCase });
  const broadcastController = new BroadcastController({ manageBroadcastsUseCase });

  return {
    sequelize: sequelizeInstance,
    models,
    authenticateToken,
    healthController,
    authController,
    userController,
    courseController,
    broadcastController,
  };
}

module.exports = createContainer;
