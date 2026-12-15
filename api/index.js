const { createApp } = require('../src/app');

let cachedApp = null;

/**
 * Entrypoint Serverless Function Vercel untuk Express.js.
 */
module.exports = (req, res) => {
  if (!cachedApp) {
    cachedApp = createApp();
  }
  return cachedApp(req, res);
};
