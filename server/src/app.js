const path = require('path');
const fs = require('fs');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const cookieParser = require('cookie-parser');
const rateLimit = require('express-rate-limit');
const { errorHandler, AppError } = require('./middleware/errorHandler');

require('dotenv').config({ path: path.join(__dirname, '../.env') });
require('dotenv').config(); // Fallback to root .env if present

const app = express();
const PORT = process.env.PORT || 5000;

// Trust reverse proxy (Hostinger Passenger / Nginx / LiteSpeed)
app.set('trust proxy', 1);

// ─── Security ───────────────────────────────────────────
// Disable strict CSP in helmet so React SPA (inline styles/scripts, external fonts, images) renders smoothly
app.use(helmet({
  contentSecurityPolicy: false,
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// ─── Static Uploads & Persistent Storage ─────────────────
const {
  domainRoot,
  PERSISTENT_UPLOAD_DIR,
  PUBLIC_HTML_UPLOAD_DIR,
  LOCAL_VERSION_UPLOADS,
  restorePreviousUploads,
  findUploadedFile,
} = require('./utils/storage');

// Automatically recover any uploaded files from previous Hostinger deployments on startup
try {
  restorePreviousUploads();
} catch (e) {
  console.warn('Uploads restore notice:', e.message);
}

// Serve from persistent shared uploads first
if (PERSISTENT_UPLOAD_DIR && fs.existsSync(PERSISTENT_UPLOAD_DIR)) {
  app.use('/uploads', express.static(PERSISTENT_UPLOAD_DIR, { maxAge: '30d' }));
}
if (PUBLIC_HTML_UPLOAD_DIR && fs.existsSync(PUBLIC_HTML_UPLOAD_DIR)) {
  app.use('/uploads', express.static(PUBLIC_HTML_UPLOAD_DIR, { maxAge: '30d' }));
}
if (LOCAL_VERSION_UPLOADS && fs.existsSync(LOCAL_VERSION_UPLOADS)) {
  app.use('/uploads', express.static(LOCAL_VERSION_UPLOADS, { maxAge: '30d' }));
}
const rootUploads = path.join(__dirname, '../../uploads');
if (fs.existsSync(rootUploads)) {
  app.use('/uploads', express.static(rootUploads, { maxAge: '30d' }));
}

// Dynamic fallback middleware: if a static file was uploaded in any previous version, find and serve it
app.get('/uploads/:filename', (req, res, next) => {
  const found = findUploadedFile(req.params.filename);
  if (found) {
    return res.sendFile(found);
  }
  next();
});

// ─── CORS ───────────────────────────────────────────────
const allowedOrigins = [
  process.env.CLIENT_URL,
  'https://swaradasareecenter.in',
  'http://swaradasareecenter.in',
  'https://www.swaradasareecenter.in',
  'http://www.swaradasareecenter.in',
  'http://localhost:5173',
  'http://localhost:5000',
  'http://localhost:3000',
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(null, true); // Fallback allow to avoid unexpected deployment CORS blockage
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'x-sync-secret'],
}));

// ─── Rate Limiting ──────────────────────────────────────
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again in a few moments.' },
  keyGenerator: (req) => {
    return (
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() ||
      req.socket?.remoteAddress ||
      'cluster-client'
    );
  },
  skip: (req) => {
    const p = req.originalUrl || req.url || '';
    if (p.includes('/api/admin') || p.includes('/api/settings') || p.includes('/api/sync')) {
      return true;
    }
    const ip = req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || '';
    return ip === '127.0.0.1' || ip === '::1';
  },
});
app.use('/api/', limiter);

// ─── Body Parsing ───────────────────────────────────────
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ extended: true, limit: '25mb' }));
app.use(cookieParser());

// ─── Logging ────────────────────────────────────────────
if (process.env.NODE_ENV !== 'test') {
  app.use(morgan('dev'));
}

// ─── Health Check ───────────────────────────────────────
app.get('/api/health', (req, res) => {
  res.json({
    status: 'ok',
    mode: 'nodejs-web-app',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
  });
});

// ─── Dynamic Favicon Direct Fallback ────────────────────
const prisma = require('./config/database');

app.get(['/favicon.ico', '/favicon.png', '/apple-touch-icon.png'], async (req, res, next) => {
  try {
    const logoSetting = await prisma.setting.findUnique({
      where: { key: 'store_logo_url' },
    });
    if (logoSetting && logoSetting.value) {
      const cleanPath = logoSetting.value.replace(/^https?:\/\/[^/]+(\/uploads\/)/i, '$1');
      if (cleanPath.startsWith('/uploads/')) {
        const filePath = path.join(__dirname, '..', cleanPath);
        if (fs.existsSync(filePath)) {
          return res.sendFile(filePath);
        }
      }
    }
  } catch (err) {
    // Fall back to static
  }
  next();
});

// ─── API Routes ─────────────────────────────────────────
const apiRoutes = require('./routes');
app.use('/api', apiRoutes);

// ─── Serve React Frontend (Single Page Application) ─────
const clientDistCandidates = [
  path.join(__dirname, '../../client/dist'),
  path.join(__dirname, '../public'),
  path.join(__dirname, '../client/dist'),
  path.join(process.cwd(), 'client/dist'),
  path.join(process.cwd(), 'public_html'),
];

let clientDistPath = null;
for (const cand of clientDistCandidates) {
  if (fs.existsSync(path.join(cand, 'index.html'))) {
    clientDistPath = cand;
    break;
  }
}

if (clientDistPath) {
  console.log(`📦 Serving React frontend from: ${clientDistPath}`);
  
  // Static assets with caching
  app.use(express.static(clientDistPath, {
    maxAge: '7d',
    index: false,
  }));

  // SPA fallback for all non-API and non-upload routes (compatible with Express 4 and Express 5)
  app.use((req, res, next) => {
    if (req.method !== 'GET') {
      return next();
    }
    if (req.originalUrl.startsWith('/api') || req.originalUrl.startsWith('/uploads')) {
      return next();
    }
    res.sendFile(path.join(clientDistPath, 'index.html'));
  });
}

// ─── 404 Handler for Unhandled API / Upload Routes ──────
app.use((req, res, next) => {
  next(new AppError(`Cannot find ${req.originalUrl} on this server`, 404));
});

// ─── Global Error Handler ───────────────────────────────
app.use(errorHandler);

// ─── Global Exception Logging ───────────────────────────
process.on('uncaughtException', (err) => {
  console.error('💥 Uncaught Exception:', err);
});
process.on('unhandledRejection', (reason, promise) => {
  console.error('💥 Unhandled Rejection at:', promise, 'reason:', reason);
});

// ─── Server Startup Function ────────────────────────────
let serverInstance = null;
function startServer() {
  if (serverInstance || process.env.NODE_ENV === 'test') {
    return serverInstance;
  }
  const listenPort = process.env.PORT || 5000;
  serverInstance = app.listen(listenPort, '0.0.0.0', () => {
    console.log(`🚀 Swarada Saree Center Node.js Web App listening on 0.0.0.0:${listenPort}`);

    // Ensure ERP schema columns exist if deployed without manual `prisma db push`
    const { ensureErpSchemaColumns } = require('./services/erpSyncService');
    ensureErpSchemaColumns().catch(() => {});

    // Automatic 50-day WhatsApp billing photo retention cleanup (preserves addresses)
    const runPhotoCleanup = async () => {
      try {
        const { cleanupExpiredWhatsAppBillPhotos } = require('./services/adminBillingService');
        const res = await cleanupExpiredWhatsAppBillPhotos(50);
        if (res.cleanedOrders > 0 || res.deletedFiles > 0) {
          console.log(
            `🧹 [Storage Cleanup] Removed ${res.deletedFiles} WhatsApp bill photo(s) from ${res.cleanedOrders} order(s) older than 50 days after label print.`
          );
        }
      } catch (err) {
        console.warn('⚠️ [Storage Cleanup] Failed:', err.message);
      }
    };
    const startupTimer = setTimeout(runPhotoCleanup, 15000);
    if (startupTimer.unref) startupTimer.unref();
    const intervalTimer = setInterval(runPhotoCleanup, 12 * 60 * 60 * 1000);
    if (intervalTimer.unref) intervalTimer.unref();
  });
  serverInstance.on('error', (err) => {
    console.error('💥 Server Listen Error:', err);
  });
  return serverInstance;
}

// Auto-start if run directly or inside Hostinger Passenger / LiteSpeed Node runner
if (
  require.main === module ||
  process.env.PASSENGER_APP_ENV ||
  process.env.PHUSION_PASSENGER ||
  process.env.NODE_RUNNER
) {
  startServer();
}

app.startServer = startServer;
module.exports = app;
