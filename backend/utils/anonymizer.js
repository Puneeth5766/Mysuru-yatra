const crypto = require('crypto');

const DEFAULT_SECRET = 'mysore-yatra-research-secret-2026';

/**
 * Returns a stable, cryptographically non-reversible pseudonym for a research entity.
 * Uses HMAC-SHA256 with an environment secret.
 * 
 * @param {string} entityType e.g. 'BUS', 'VMU', 'DEPOT', 'DRIVER'
 * @param {string|number} rawId Original identifier
 * @param {string} [customSecret] Optional override secret (defaults to process.env.ANONYMIZATION_SECRET)
 * @returns {string} Pseudonym in format: {ENTITY}_{HASH}
 */
function pseudonymize(entityType, rawId, customSecret) {
  if (rawId === null || rawId === undefined || rawId === '') {
    return `${String(entityType).toUpperCase()}_ANON_UNKNOWN`;
  }
  const secret = customSecret || process.env.ANONYMIZATION_SECRET || DEFAULT_SECRET;
  const normalizedType = String(entityType).toUpperCase();
  const rawStr = String(rawId).trim();

  const hmac = crypto.createHmac('sha256', secret);
  hmac.update(`${normalizedType}:${rawStr}`);
  const digest = hmac.digest('hex').slice(0, 10).toUpperCase();

  return `${normalizedType}_${digest}`;
}

/**
 * Prepares a trip and its associated telemetry pings for research publication or export,
 * enforcing pseudonymization by default unless explicitly overridden by an administrator.
 * 
 * @param {Object} trip The trip document
 * @param {Array} pings Array of location log documents
 * @param {boolean} [includeRaw=false] Whether to preserve unmasked raw depot identifiers
 * @returns {Object} Anonymized research dataset
 */
function anonymizeTripExport(trip, pings = [], includeRaw = false) {
  const busIdentifier = trip.bus?.busNumber || (typeof trip.bus === 'string' ? trip.bus : trip.bus?._id || 'unknown');
  const routeIdentifier = trip.route?.name || (typeof trip.route === 'string' ? trip.route : 'unknown');

  const firstPing = pings[0] || {};
  const rawDepot = firstPing.rawDepotData || trip.rawDepotTripDetails || {};

  const exportedTrip = {
    tripId: trip._id,
    source: trip.source,
    busPseudonym: pseudonymize('BUS', busIdentifier),
    vmuPseudonym: pseudonymize('VMU', rawDepot.vmu_id || 'vmu-default'),
    depotPseudonym: pseudonymize('DEPOT', rawDepot.depot_id || 'depot-default'),
    route: routeIdentifier,
    startTime: trip.startTime,
    endTime: trip.endTime,
    summary: trip.summary || {},
    halts: (trip.halts || []).map(h => ({
      startTime: h.startTime,
      endTime: h.endTime,
      durationSeconds: h.durationSeconds,
      latitude: h.latitude,
      longitude: h.longitude,
      layoverType: h.layoverType,
      isTerminusLayover: h.isTerminusLayover
    })),
    cleaningVersion: trip.cleaningVersion || 'uncleaned',
    pingCount: pings.length
  };

  if (includeRaw) {
    exportedTrip.rawBusIdentifier = busIdentifier;
    exportedTrip.rawDepotTripDetails = trip.rawDepotTripDetails;
  }

  const exportedPings = pings.map(p => {
    const item = {
      timestamp: p.deviceTimestamp,
      latitude: p.latitude,
      longitude: p.longitude,
      speedKmh: p.speed,
      heading: p.heading,
      flags: p.flags || {},
      metrics: p.metrics || {},
      cleaningVersion: p.cleaningVersion
    };

    if (includeRaw) {
      item.rawDepotData = p.rawDepotData;
      item.sourceRowNumber = p.sourceRowNumber;
      item.serverReceiveTime = p.serverReceiveTime;
    }

    return item;
  });

  return {
    metadata: {
      generatedAt: new Date(),
      anonymized: !includeRaw,
      totalPings: pings.length
    },
    trip: exportedTrip,
    telemetry: exportedPings
  };
}

module.exports = {
  pseudonymize,
  anonymizeTripExport,
  DEFAULT_SECRET
};
