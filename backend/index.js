const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const path = require('path');
const { Server } = require('socket.io');

const {
  PORT,
  MONGODB_URI,
  ALLOWED_ORIGINS,
  NODE_ENV
} = require('./config/env');

const securityHeaders = require('./middleware/securityHeaders');

const app = express();

// Security: Strip X-Powered-By header to avoid fingerprinting
app.disable('x-powered-by');

// Security: Attach standard OWASP secure HTTP response headers
app.use(securityHeaders);

// Security: Restricted Cross-Origin Access (CORS)
const corsOptions = {
  origin: (origin, callback) => {
    // Allow non-browser requests (e.g. mobile apps, curl, server-to-server)
    if (!origin) return callback(null, true);

    if (ALLOWED_ORIGINS.includes(origin)) {
      return callback(null, true);
    }

    // In development mode, tolerate localhost and 127.0.0.1 on varying ports
    if (NODE_ENV !== 'production' && (origin.includes('localhost') || origin.includes('127.0.0.1'))) {
      return callback(null, true);
    }

    return callback(new Error(`CORS policy rejection: Origin ${origin} is not allowed.`));
  },
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS', 'PATCH'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With']
};

app.use(cors(corsOptions));
app.use(express.json({ limit: '2mb' }));

// Mount API Routes
const healthRoutes = require('./routes/health');
const adminRoutes = require('./routes/admin');
const routeRoutes = require('./routes/route');
const busRoutes = require('./routes/bus');
const publicRoutes = require('./routes/public');
const bookingRoutes = require('./routes/booking');
const driverRoutes = require('./routes/driver');
const mlRoutes = require('./routes/ml');

app.use('/api/health', healthRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/admin/ml', mlRoutes);
app.use('/api/ml', mlRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/buses', busRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/driver', driverRoutes);

// Serve compiled frontend in production
if (NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '../frontend/dist');
  app.use(express.static(distPath, {
    setHeaders: (res, filePath) => {
      if (filePath.endsWith('sw.js') || filePath.endsWith('registerSW.js')) {
        res.setHeader('Service-Worker-Allowed', '/');
        res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      }
    }
  }));
  app.use((req, res, next) => {
    if (req.method !== 'GET' || req.path.startsWith('/api') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// Global error handling middleware (CORS failures, unhandled exceptions)
app.use((err, req, res, next) => {
  if (err.message && err.message.includes('CORS policy rejection')) {
    return res.status(403).json({
      message: 'Access denied: Cross-origin request blocked by security policy.',
      error: err.message
    });
  }
  console.error('[SERVER UNHANDLED ERROR]', err);
  res.status(err.status || 500).json({
    message: 'Internal server error occurred. Please try again later.',
    error: NODE_ENV === 'development' ? err.message : undefined
  });
});

// Socket.IO Server Setup with restricted CORS origins
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: ALLOWED_ORIGINS,
    methods: ['GET', 'POST'],
    credentials: true
  }
});

// Initialize socketService with the io instance
const socketService = require('./services/socketService');
socketService.init(io);

io.on('connection', (socket) => {
  console.log(`[Socket.IO] Client connected: ${socket.id}`);

  socket.on('disconnect', () => {
    console.log(`[Socket.IO] Client disconnected: ${socket.id}`);
  });
});

// Database connection & service initializations
if (process.env.NODE_ENV !== 'test') {
  mongoose.connect(MONGODB_URI)
    .then(() => {
      console.log('Connected to MongoDB');

      // Start the simulator service
      const busSimulator = require('./services/busSimulator');
      busSimulator.start(io);

      // Start background trip monitor (auto-ends 5m inactive trips, flags 60s signal-lost)
      const tripMonitorService = require('./services/tripMonitorService');
      tripMonitorService.start(10000); // Check every 10 seconds

      // Start driver monitoring watchdog
      const watchdogService = require('./services/watchdogService');
      watchdogService.start();

      // Start HTTP & Socket server
      server.listen(PORT, () => {
        console.log(`Server is running on port ${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Error connecting to MongoDB', err);
    });
}

module.exports = { app, server, io };
