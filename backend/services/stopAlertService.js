const monitoringConfig = require('../config/monitoringConfig');
const { evaluateStopProximity, projectBusAlongRoute } = require('../utils/distanceAlongRoute');

// Optional DB models - lazy required or guarded so service works in unit tests without DB
let Route = null;
let Stop = null;
try {
  Route = require('../models/Route');
  Stop = require('../models/Stop');
} catch (e) {
  // DB models not loaded (e.g. running mock unit test)
}

class StopAlertService {
  constructor() {
    // Map of active subscriptions: subscriptionKey -> subscriptionObject
    this.subscriptions = new Map();

    // Cache of route vertices and stop chainages: routeId -> { vertices, stops: { stopId -> chainage } }
    this.routeCache = new Map();

    // Reference to Socket.IO instance
    this.io = null;

    // Start background TTL cleaner every 60 seconds
    this.cleanupTimer = setInterval(() => {
      this.cleanupExpired();
    }, 60000);
    if (this.cleanupTimer.unref) {
      this.cleanupTimer.unref();
    }
  }

  setIo(io) {
    this.io = io;
  }

  /**
   * Generates a unique subscription key based on client and stop
   */
  getSubscriptionKey(clientId, stopId) {
    return `${clientId || 'anon'}_${stopId}`;
  }

  /**
   * Caches or updates route geometry and stop data in memory
   */
  setRouteCache(routeId, vertices, stopsMap = {}) {
    if (!routeId) return;
    this.routeCache.set(String(routeId), {
      vertices,
      stops: stopsMap
    });
  }

  /**
   * Subscribes an anonymous passenger client to proximity alerts for a stop
   */
  async subscribe({
    socketId,
    clientId,
    busId,
    routeId,
    stopId,
    stopName = 'Your Stop',
    stopNameKannada = null,
    stopChainage = null,
    routeVertices = null
  }) {
    if (!socketId || !stopId) {
      return { success: false, message: 'socketId and stopId are required' };
    }

    const key = this.getSubscriptionKey(clientId || socketId, stopId);
    const ttlSeconds = monitoringConfig.STOP_SUBSCRIPTION_TTL_SECONDS || 1800;
    const now = Date.now();

    // Resolve vertices & chainage if not provided
    let resolvedVertices = routeVertices;
    let resolvedChainage = stopChainage;

    // Check in-memory route cache first
    if (routeId && this.routeCache.has(String(routeId))) {
      const cached = this.routeCache.get(String(routeId));
      if (!resolvedVertices && cached.vertices) resolvedVertices = cached.vertices;
      if (resolvedChainage === null && cached.stops && cached.stops[String(stopId)] !== undefined) {
        resolvedChainage = cached.stops[String(stopId)];
      }
    }

    // Lookup from MongoDB if available and still missing
    if ((!resolvedVertices || resolvedChainage === null) && Route && Stop) {
      try {
        if (!resolvedVertices && routeId) {
          const routeDoc = await Route.findById(routeId).lean();
          if (routeDoc && routeDoc.geometry && routeDoc.geometry.vertices) {
            resolvedVertices = routeDoc.geometry.vertices;
          }
        }

        if (resolvedChainage === null && stopId) {
          const stopDoc = await Stop.findById(stopId).lean();
          if (stopDoc && typeof stopDoc.chainage === 'number') {
            resolvedChainage = stopDoc.chainage;
            if (!stopName && stopDoc.name) stopName = stopDoc.name;
          }
        }
      } catch (err) {
        console.warn(`[StopAlertService] DB lookup error for route ${routeId} / stop ${stopId}:`, err.message);
      }
    }

    const sub = {
      key,
      socketId,
      clientId: clientId || socketId,
      busId: busId ? String(busId) : null,
      routeId: routeId ? String(routeId) : null,
      stopId: String(stopId),
      stopName: stopName || 'Your Stop',
      stopNameKannada,
      stopChainage: resolvedChainage,
      routeVertices: resolvedVertices,
      stage: 'idle', // 'idle' | 'approaching' | 'leave_now' | 'passed'
      lastRemainingMeters: null,
      isOffRoute: false,
      createdAt: now,
      expiresAt: now + (ttlSeconds * 1000)
    };

    this.subscriptions.set(key, sub);

    // Send immediate confirmation to subscriber socket
    if (this.io) {
      this.io.to(socketId).emit('passenger:watch_started', {
        stopId: sub.stopId,
        stopName: sub.stopName,
        busId: sub.busId,
        routeId: sub.routeId,
        stopChainage: sub.stopChainage,
        expiresAt: sub.expiresAt
      });
    }

    return { success: true, subscription: sub };
  }

  /**
   * Unsubscribes a passenger client
   */
  unsubscribe({ socketId, clientId, stopId }) {
    if (stopId && (clientId || socketId)) {
      const key = this.getSubscriptionKey(clientId || socketId, stopId);
      const deleted = this.subscriptions.delete(key);
      return { success: true, count: deleted ? 1 : 0 };
    }

    // If only socketId provided, remove all subscriptions for this socket
    let count = 0;
    for (const [k, sub] of this.subscriptions.entries()) {
      if (sub.socketId === socketId || (clientId && sub.clientId === clientId)) {
        if (!stopId || sub.stopId === String(stopId)) {
          this.subscriptions.delete(k);
          count++;
        }
      }
    }

    return { success: true, count };
  }

  /**
   * Cleans up on socket disconnect
   */
  removeSocket(socketId) {
    if (!socketId) return;
    for (const [k, sub] of this.subscriptions.entries()) {
      if (sub.socketId === socketId) {
        this.subscriptions.delete(k);
      }
    }
  }

  /**
   * Clean up expired subscriptions
   */
  cleanupExpired() {
    const now = Date.now();
    for (const [k, sub] of this.subscriptions.entries()) {
      if (sub.expiresAt <= now) {
        this.subscriptions.delete(k);
      }
    }
  }

  /**
   * Clear all (useful for unit tests)
   */
  clearAll() {
    this.subscriptions.clear();
    this.routeCache.clear();
  }

  /**
   * Count active subscriptions
   */
  getSubscriptionCount() {
    return this.subscriptions.size;
  }

  /**
   * Ingests a bus location update and evaluates subscribed passenger stops.
   * Called whenever `socketService.broadcastLocationUpdate(payload)` is triggered.
   * 
   * @param {Object} busPayload
   */
  async handleBusLocationUpdate(busPayload) {
    if (!busPayload || typeof busPayload.latitude !== 'number' || typeof busPayload.longitude !== 'number') {
      return;
    }

    if (this.subscriptions.size === 0) {
      return;
    }

    const busIdStr = busPayload.busId ? String(busPayload.busId) : null;
    const routeIdStr = busPayload.routeId ? String(busPayload.routeId) : null;
    const busLocation = {
      latitude: busPayload.latitude,
      longitude: busPayload.longitude
    };
    const busSource = busPayload.source || (busPayload.currentLocation && busPayload.currentLocation.source) || 'live';

    const now = Date.now();

    for (const [key, sub] of this.subscriptions.entries()) {
      // Check expiration
      if (sub.expiresAt <= now) {
        this.subscriptions.delete(key);
        continue;
      }

      // Check if this bus update matches the subscription
      const matchBus = sub.busId ? (sub.busId === busIdStr) : true;
      const matchRoute = sub.routeId ? (sub.routeId === routeIdStr) : true;

      if (!matchBus || !matchRoute) {
        continue;
      }

      // Ensure geometry and stop chainage are available
      let vertices = sub.routeVertices;
      let stopChainage = sub.stopChainage;

      if ((!vertices || stopChainage === null) && sub.routeId && this.routeCache.has(sub.routeId)) {
        const cached = this.routeCache.get(sub.routeId);
        if (!vertices) vertices = cached.vertices;
        if (stopChainage === null && cached.stops) stopChainage = cached.stops[sub.stopId];
      }

      if ((!vertices || stopChainage === null) && Route && Stop && sub.routeId) {
        try {
          if (!vertices) {
            const rDoc = await Route.findById(sub.routeId).lean();
            if (rDoc && rDoc.geometry && rDoc.geometry.vertices) {
              vertices = rDoc.geometry.vertices;
              sub.routeVertices = vertices;
            }
          }
          if (stopChainage === null) {
            const sDoc = await Stop.findById(sub.stopId).lean();
            if (sDoc && typeof sDoc.chainage === 'number') {
              stopChainage = sDoc.chainage;
              sub.stopChainage = stopChainage;
            }
          }
        } catch (e) {
          // Ignore DB lookup error
        }
      }

      if (!vertices || stopChainage === null || vertices.length === 0) {
        // Without route vertices and stop chainage, cannot compute along-route distance
        continue;
      }

      // Evaluate proximity with hysteresis and jump handling
      const result = evaluateStopProximity({
        busLocation,
        routeVertices: vertices,
        stopChainage,
        lastRemainingMeters: sub.lastRemainingMeters,
        currentStage: sub.stage,
        approachingThreshold: monitoringConfig.STOP_APPROACHING_TRIGGER_METERS,
        leaveNowThreshold: monitoringConfig.STOP_ALERT_TRIGGER_METERS
      });

      // Update subscription tracking fields
      sub.isOffRoute = result.isOffRoute;
      if (result.remainingMeters !== null) {
        sub.lastRemainingMeters = result.remainingMeters;
      }

      // Progress event for live UI distance counter
      if (this.io) {
        this.io.to(sub.socketId).emit('passenger:watch_progress', {
          busId: busPayload.busId,
          busNumber: busPayload.busNumber,
          stopId: sub.stopId,
          stopName: sub.stopName,
          remainingMeters: result.remainingMeters,
          isOffRoute: result.isOffRoute,
          stage: result.nextStage,
          busSource,
          timestamp: busPayload.timestamp || new Date()
        });
      }

      // Handle alerts
      if (result.shouldAlert) {
        sub.stage = result.nextStage;

        if (result.alertType === 'approaching') {
          if (this.io) {
            this.io.to(sub.socketId).emit('passenger:stop_approaching', {
              busId: busPayload.busId,
              busNumber: busPayload.busNumber,
              stopId: sub.stopId,
              stopName: sub.stopName,
              stopNameKannada: sub.stopNameKannada,
              remainingMeters: result.remainingMeters,
              busSource,
              message: `Approaching ${sub.stopName} (~${Math.round(result.remainingMeters)}m away). Get ready.`
            });
          }
        } else if (result.alertType === 'leave_now') {
          if (this.io) {
            this.io.to(sub.socketId).emit('passenger:stop_leave_now', {
              busId: busPayload.busId,
              busNumber: busPayload.busNumber,
              stopId: sub.stopId,
              stopName: sub.stopName,
              stopNameKannada: sub.stopNameKannada,
              remainingMeters: result.remainingMeters,
              isJumped: result.isJumped,
              busSource,
              message: `Leave now! ${sub.stopName} is ~${Math.round(result.remainingMeters)}m ahead. Get ready to get off!`
            });
          }
        } else if (result.alertType === 'passed') {
          if (this.io) {
            this.io.to(sub.socketId).emit('passenger:stop_passed', {
              busId: busPayload.busId,
              busNumber: busPayload.busNumber,
              stopId: sub.stopId,
              stopName: sub.stopName,
              message: `Bus has passed ${sub.stopName}.`
            });
          }
          // Remove completed subscription
          this.subscriptions.delete(key);
        }
      }

      // If stop has been passed and stage transitioned to 'passed', clean up
      if (result.hasPassed && result.nextStage === 'passed' && sub.stage === 'passed') {
        this.subscriptions.delete(key);
      }
    }
  }
}

// Export singleton instance
const stopAlertServiceInstance = new StopAlertService();
module.exports = stopAlertServiceInstance;
