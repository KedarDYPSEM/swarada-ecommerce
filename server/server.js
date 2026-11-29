// ─────────────────────────────────────────────────────────────
// Swarada Saree Center - Server Entrypoint for Hostinger Web App
// ─────────────────────────────────────────────────────────────

const path = require('path');
const fs = require('fs');
const Module = require('module');

// Ensure both local and parent node_modules are included in require paths
const extraPaths = [
  path.join(__dirname, 'node_modules'),
  path.join(__dirname, '../node_modules')
].filter(fs.existsSync);
if (extraPaths.length > 0) {
  process.env.NODE_PATH = extraPaths.join(path.delimiter) + (process.env.NODE_PATH ? path.delimiter + process.env.NODE_PATH : '');
  Module._initPaths();
}

// Load environment variables from .env
const envPath = path.join(__dirname, '.env');
if (fs.existsSync(envPath)) {
  require('dotenv').config({ path: envPath });
}
require('dotenv').config();

const app = require('./src/app');

// Ensure server is started
if (typeof app.startServer === 'function') {
  app.startServer();
}

module.exports = app;
