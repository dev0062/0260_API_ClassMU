const pool = require('./config/db');
const PasswordHasher = require('./infrastructure/security/PasswordHasher');
const JwtTokenService = require('./infrastructure/security/JwtTokenService');
const ConsoleNotificationService = require('./infrastructure/notifications/ConsoleNotificationService');
const PgUserRepository = require('./infrastructure/repositories/PgUserRepository');
const PgCourseRepository = require('./infrastructure/repositories/PgCourseRepository');
const PgBroadcastRepository = require('./infrastructure/repositories/PgBroadcastRepository');

const LoginUseCase = require('./application/usecases/auth/LoginUseCase');
const GetCurrentProfileUseCase = require('./application/usecases/auth/GetCurrentProfileUseCase');
const UpdateFcmTokenUseCase = require('./application/usecases/auth/UpdateFcmTokenUseCase');
const ManageUsersUseCase = require('./application/usecases/users/ManageUsersUseCase');
const GetCoursesByRoleUseCase = require('./application/usecases/courses/GetCoursesByRoleUseCase');
const ManageBroadcastsUseCase = require('./application/usecases/broadcasts/ManageBroadcastsUseCase');

const AuthController = require('./interfaces/http/controllers/AuthController');
const UserController = require('./interfaces/http/controllers/UserController');
const CourseController = require('./interfaces/http/controllers/CourseController');
const BroadcastController = require('./interfaces/http/controllers/BroadcastController');
const HealthController = require('./interfaces/http/controllers/HealthController');
const { createAuthenticateToken } = require('./interfaces/http/middleware/authMiddleware');

/**
 * Composition Root Clean Architecture Backend ClassMU.
 * Merakit Infrastructure -> Application UseCases -> HTTP Controllers & Middleware.
 */
function createContainer() {
  // Infrastructure
  const passwordHasher = new PasswordHasher();
  const tokenService = new JwtTokenService();
  const notificationService = new ConsoleNotificationService();
  const userRepository = new PgUserRepository(pool);
  const courseRepository = new PgCourseRepository(pool);
  const broadcastRepository = new PgBroadcastRepository(pool);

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

  // HTTP Interfaces
  const authenticateToken = createAuthenticateToken(tokenService);
  const healthController = new HealthController({ pool });
  const authController = new AuthController({
    loginUseCase,
    getCurrentProfileUseCase,
    updateFcmTokenUseCase,
  });
  const userController = new UserController({ manageUsersUseCase });
  const courseController = new CourseController({ getCoursesByRoleUseCase });
  const broadcastController = new BroadcastController({ manageBroadcastsUseCase });

  return {
    authenticateToken,
    healthController,
    authController,
    userController,
    courseController,
    broadcastController,
  };
}

module.exports = createContainer;
