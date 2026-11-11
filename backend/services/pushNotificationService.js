const webpush = require('web-push');
const mongoose = require('mongoose');
const Admin = require('../models/Admin');

const VAPID_PUBLIC_KEY = process.env.VAPID_PUBLIC_KEY || 'BDveFI36ieYuWRW4GYA5Qg-EWNlSoD5MBEZ7zl2hFHKYA89cInCqQFHAu_BRZdpwmjL8aQ5G5I4wUcjZyHp8YKg';
const VAPID_PRIVATE_KEY = process.env.VAPID_PRIVATE_KEY || 'DXC3RGo0NiRZMPi94hJmGBmci8KnKR8JbvlSRSuUg5Q';
const VAPID_SUBJECT = process.env.VAPID_SUBJECT || 'mailto:admin@mysuruyatra.in';

let isConfigured = false;
try {
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY) {
    webpush.setVapidDetails(VAPID_SUBJECT, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    isConfigured = true;
  }
} catch (err) {
  console.warn('[PushNotificationService] VAPID initialization warning:', err.message);
}

class PushNotificationService {
  getPublicKey() {
    return VAPID_PUBLIC_KEY;
  }

  isPushAvailable() {
    return isConfigured;
  }

  /**
   * Subscribes an admin account to web push notifications
   */
  async subscribeAdmin(adminId, subscription) {
    if (!subscription || !subscription.endpoint || !subscription.keys) {
      throw new Error('Invalid push subscription object');
    }

    const admin = await Admin.findById(adminId);
    if (!admin) {
      throw new Error('Admin not found');
    }

    if (!admin.pushSubscriptions) {
      admin.pushSubscriptions = [];
    }

    // Deduplicate existing endpoint
    const existingIdx = admin.pushSubscriptions.findIndex(s => s.endpoint === subscription.endpoint);
    if (existingIdx !== -1) {
      admin.pushSubscriptions[existingIdx] = {
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        createdAt: new Date()
      };
    } else {
      admin.pushSubscriptions.push({
        endpoint: subscription.endpoint,
        keys: subscription.keys,
        createdAt: new Date()
      });
    }

    await admin.save();
    return { success: true, count: admin.pushSubscriptions.length };
  }

  /**
   * Unsubscribes an admin device
   */
  async unsubscribeAdmin(adminId, endpoint) {
    const admin = await Admin.findById(adminId);
    if (!admin || !admin.pushSubscriptions) {
      return { success: true, count: 0 };
    }

    admin.pushSubscriptions = admin.pushSubscriptions.filter(s => s.endpoint !== endpoint);
    await admin.save();
    return { success: true, count: admin.pushSubscriptions.length };
  }

  /**
   * Sends web push notification to all subscribed administrators when an alert is raised
   */
  async sendAdminAlertPush(alert) {
    if (!isConfigured || !alert || mongoose.connection.readyState !== 1) return;

    try {
      const admins = await Admin.find({ 'pushSubscriptions.0': { $exists: true } });
      if (!admins || admins.length === 0) return;

      const payload = JSON.stringify({
        title: `🚨 Mysuru Yatra Alert: ${alert.type || 'Driver Monitor'}`,
        body: alert.message || 'Operational alert raised',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: alert.dedupKey || `alert-${alert._id}`,
        data: {
          alertId: alert._id,
          busId: alert.bus,
          routeId: alert.route,
          type: alert.type,
          url: '/admin/dashboard'
        }
      });

      for (const admin of admins) {
        const deadEndpoints = [];

        for (const sub of admin.pushSubscriptions) {
          try {
            await webpush.sendNotification({
              endpoint: sub.endpoint,
              keys: sub.keys
            }, payload);
          } catch (err) {
            // If subscription has expired or unsubscribed, remove it
            if (err.statusCode === 404 || err.statusCode === 410) {
              deadEndpoints.push(sub.endpoint);
            } else {
              console.warn(`[PushNotificationService] Failed push to ${sub.endpoint}:`, err.message);
            }
          }
        }

        // Clean up dead subscriptions
        if (deadEndpoints.length > 0) {
          admin.pushSubscriptions = admin.pushSubscriptions.filter(s => !deadEndpoints.includes(s.endpoint));
          await admin.save();
        }
      }
    } catch (err) {
      console.warn('[PushNotificationService] sendAdminAlertPush error:', err.message);
    }
  }
}

module.exports = new PushNotificationService();
