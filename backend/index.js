require('dotenv').config();
const express = require('express');
const mongoose = require('mongoose');
const cors = require('cors');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(cors());
app.use(express.json());

// Mount API Routes
const healthRoutes = require('./routes/health');
const adminRoutes = require('./routes/admin');
const routeRoutes = require('./routes/route');
const busRoutes = require('./routes/bus');
const publicRoutes = require('./routes/public');
const bookingRoutes = require('./routes/booking');
const driverRoutes = require('./routes/driver');
const path = require('path');

app.use('/api/health', healthRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/routes', routeRoutes);
app.use('/api/buses', busRoutes);
app.use('/api/public', publicRoutes);
app.use('/api/bookings', bookingRoutes);
app.use('/api/driver', driverRoutes);

// Serve compiled frontend in production
if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(__dirname, '../frontend/dist');
  app.use(express.static(distPath));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api')) return next();
    res.sendFile(path.join(distPath, 'index.html'));
  });
}

// Socket.IO Server Setup
const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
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
mongoose.connect(process.env.MONGODB_URI)
  .then(() => {
    console.log('Connected to MongoDB');

    // Start the simulator service
    const busSimulator = require('./services/busSimulator');
    busSimulator.start(io);

    // Start background trip monitor (auto-ends 5m inactive trips, flags 60s signal-lost)
    const tripMonitorService = require('./services/tripMonitorService');
    tripMonitorService.start(10000); // Check every 10 seconds

    // Start HTTP & Socket server
    server.listen(PORT, () => {
      console.log(`Server is running on port ${PORT}`);
    });
  })
  .catch((err) => {
    console.error('Error connecting to MongoDB', err);
  });
