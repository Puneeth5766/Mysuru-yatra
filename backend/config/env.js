const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.join(__dirname, '../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const PORT = process.env.PORT || 5000;
const MONGODB_URI = process.env.MONGODB_URI || process.env.MONGO_URI || 'mongodb://localhost:27017/smart-bus-tracking';

// JWT Secret: loaded from environment only. Never fallback to insecure defaults in production.
const rawJwtSecret = process.env.JWT_SECRET || process.env.JWT_secret;

let JWT_SECRET = rawJwtSecret;

if (!JWT_SECRET) {
  if (NODE_ENV === 'production') {
    throw new Error('FATAL SECURITY ERROR: JWT_SECRET environment variable is missing in production environment.');
  } else {
    // Development fallback with prominent security advisory
    console.warn('[SECURITY NOTICE] JWT_SECRET is not set in .env. Using development fallback secret.');
    JWT_SECRET = 'mysuru-yatra-dev-secret-key-391857182934';
  }
}

// Token expiries
const JWT_ADMIN_EXPIRY = process.env.JWT_ADMIN_EXPIRY || '1d';
const JWT_DRIVER_EXPIRY = process.env.JWT_DRIVER_EXPIRY || '12h';

// Allowed CORS Origins
const defaultAllowedOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5000',
  'http://127.0.0.1:5000'
];

const customOrigins = process.env.ALLOWED_ORIGINS
  ? process.env.ALLOWED_ORIGINS.split(',').map(o => o.trim()).filter(Boolean)
  : [];

if (process.env.RENDER_EXTERNAL_URL) {
  customOrigins.push(process.env.RENDER_EXTERNAL_URL.trim().replace(/\/+$/, ''));
}

const ALLOWED_ORIGINS = [...new Set([...defaultAllowedOrigins, ...customOrigins])];

module.exports = {
  NODE_ENV,
  PORT,
  MONGODB_URI,
  JWT_SECRET,
  JWT_ADMIN_EXPIRY,
  JWT_DRIVER_EXPIRY,
  ALLOWED_ORIGINS
};
