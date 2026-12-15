require('dotenv').config();
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');

const createContainer = require('./container');
const createHealthRouter = require('./routes/healthRoutes');
const createAuthRouter = require('./routes/authRoutes');
const createUserRouter = require('./routes/userRoutes');
const createCourseRouter = require('./routes/courseRoutes');
const createBroadcastRouter = require('./routes/broadcastRoutes');
const notFoundHandler = require('./middleware/notFoundHandler');
const errorHandler = require('./middleware/errorHandler');

function createApp({ sequelize } = {}) {
  const app = express();
  const container = createContainer(sequelize);

  app.use(cors());
  app.use(express.json());
  app.use(morgan('dev'));

  app.use('/api/health', createHealthRouter(container));
  app.use('/api/auth', createAuthRouter(container));
  app.use('/api/users', createUserRouter(container));
  app.use('/api/courses', createCourseRouter(container));
  app.use('/api/broadcasts', createBroadcastRouter(container));

  app.use(notFoundHandler);
  app.use(errorHandler);
  app.locals.sequelize = container.sequelize;
  return app;
}

async function startServer() {
  const app = createApp();
  const PORT = process.env.PORT || 8080;

  try {
    await app.locals.sequelize.authenticate();
    console.log('Koneksi PostgreSQL melalui Sequelize ORM berhasil.');
  } catch (err) {
    console.error('Gagal menghubungkan Sequelize ke PostgreSQL:', err.message);
  }

  return app.listen(PORT, () => {
    console.log(`ClassMU REST API berjalan di http://localhost:${PORT}`);
  });
}

if (require.main === module) {
  startServer();
}

module.exports = { createApp, startServer };
