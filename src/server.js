require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const createContainer = require('./container');
const createAuthRouter = require('./interfaces/http/routes/authRoutes');
const createUserRouter = require('./interfaces/http/routes/userRoutes');
const createCourseRouter = require('./interfaces/http/routes/courseRoutes');
const createBroadcastRouter = require('./interfaces/http/routes/broadcastRoutes');
const errorHandler = require('./interfaces/http/middleware/errorHandler');

function createApp() {
  const app = express();
  const container = createContainer();

  app.use(cors());
  app.use(express.json());
  app.use(morgan('dev'));

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      service: 'ClassMU API (PostgreSQL - Clean Architecture)',
    });
  });

  app.use('/api/auth', createAuthRouter(container));
  app.use('/api/users', createUserRouter(container));
  app.use('/api/courses', createCourseRouter(container));
  app.use('/api/broadcasts', createBroadcastRouter(container));

  app.use(errorHandler);
  return app;
}

if (require.main === module) {
  const app = createApp();
  const PORT = process.env.PORT || 8080;
  app.listen(PORT, () => {
    console.log(`ClassMU REST API berjalan di http://localhost:${PORT}`);
  });
}

module.exports = { createApp };
