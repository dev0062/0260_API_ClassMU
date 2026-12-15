const { createApp } = require('./app');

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
