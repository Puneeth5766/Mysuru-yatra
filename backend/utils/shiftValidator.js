/**
 * Shift Schedule Validation and Overlap Detection Utility
 * Handles timezone-aware checks and interval overlap algorithms.
 */

const TIME_REGEX = /^([01]\d|2[0-3]):([0-5]\d)$/;

const DAY_MAP = {
  sunday: 0, sun: 0, '0': 0, 0: 0,
  monday: 1, mon: 1, '1': 1, 1: 1,
  tuesday: 2, tue: 2, '2': 2, 2: 2,
  wednesday: 3, wed: 3, '3': 3, 3: 3,
  thursday: 4, thu: 4, '4': 4, 4: 4,
  friday: 5, fri: 5, '5': 5, 5: 5,
  saturday: 6, sat: 6, '6': 6, 6: 6
};

/**
 * Parses "HH:mm" 24h format into minutes from midnight (0 - 1439).
 * Returns null if invalid.
 */
function parseTimeToMinutes(timeStr) {
  if (typeof timeStr !== 'string') return null;
  const match = timeStr.trim().match(TIME_REGEX);
  if (!match) return null;
  const hours = parseInt(match[1], 10);
  const minutes = parseInt(match[2], 10);
  return hours * 60 + minutes;
}

/**
 * Normalizes an array of days into sorted unique integers [0..6] (0=Sunday .. 6=Saturday).
 */
function normalizeDaysOfWeek(days) {
  if (!Array.isArray(days)) return null;
  const normalized = new Set();

  for (const day of days) {
    const key = typeof day === 'string' ? day.trim().toLowerCase() : day;
    if (DAY_MAP[key] !== undefined) {
      normalized.add(DAY_MAP[key]);
    } else {
      return null; // invalid day value
    }
  }

  return normalized.size > 0 ? Array.from(normalized).sort((a, b) => a - b) : null;
}

/**
 * Validates shift input parameters:
 * - valid bus
 * - valid start and end times
 * - shift end strictly after start
 * - valid days of week
 */
function validateShiftInput(data) {
  const errors = [];

  if (!data.bus) {
    errors.push('Bus ID is required.');
  }

  const startMinutes = parseTimeToMinutes(data.startTime);
  if (startMinutes === null) {
    errors.push('startTime must be a valid 24-hour time in HH:mm format (e.g. "06:00").');
  }

  const endMinutes = parseTimeToMinutes(data.endTime);
  if (endMinutes === null) {
    errors.push('endTime must be a valid 24-hour time in HH:mm format (e.g. "14:00").');
  }

  if (startMinutes !== null && endMinutes !== null) {
    if (endMinutes <= startMinutes) {
      errors.push(`Shift end time (${data.endTime}) must be strictly after start time (${data.startTime}).`);
    }
  }

  const daysOfWeek = normalizeDaysOfWeek(data.daysOfWeek);
  if (!daysOfWeek || daysOfWeek.length === 0) {
    errors.push('daysOfWeek must be a non-empty array of days (0=Sunday to 6=Saturday, or day names).');
  }

  return {
    isValid: errors.length === 0,
    errors,
    sanitized: errors.length === 0 ? {
      startTime: data.startTime.trim(),
      endTime: data.endTime.trim(),
      startMinutes,
      endMinutes,
      daysOfWeek
    } : null
  };
}

/**
 * Checks whether a candidate shift overlaps with any existing shifts for the same bus.
 *
 * Overlap condition:
 * - Both shifts belong to the same bus
 * - Both shifts are active
 * - Shifts share at least one day in daysOfWeek
 * - Time intervals [s1, e1) and [s2, e2) overlap: Math.max(s1, s2) < Math.min(e1, e2)
 *
 * @param {Object} candidate - { startTime, endTime, daysOfWeek, active }
 * @param {Array} existingShifts - Array of shift objects
 * @param {String|ObjectId|null} excludeShiftId - Optional shift ID to ignore (for updates)
 * @returns {Object} - { hasOverlap: boolean, conflictingShift: Object|null, sharedDays: Array }
 */
function checkShiftOverlap(candidate, existingShifts, excludeShiftId = null) {
  if (!candidate || !Array.isArray(existingShifts)) {
    return { hasOverlap: false, conflictingShift: null, sharedDays: [] };
  }

  // Inactive candidate shifts do not cause conflict
  if (candidate.active === false) {
    return { hasOverlap: false, conflictingShift: null, sharedDays: [] };
  }

  const candStart = parseTimeToMinutes(candidate.startTime);
  const candEnd = parseTimeToMinutes(candidate.endTime);
  const candDays = normalizeDaysOfWeek(candidate.daysOfWeek);

  if (candStart === null || candEnd === null || !candDays) {
    return { hasOverlap: false, conflictingShift: null, sharedDays: [] };
  }

  const excludeIdStr = excludeShiftId ? String(excludeShiftId) : null;

  for (const existing of existingShifts) {
    // Skip self when updating
    const existingIdStr = existing._id ? String(existing._id) : (existing.id ? String(existing.id) : null);
    if (excludeIdStr && existingIdStr === excludeIdStr) {
      continue;
    }

    // Inactive existing shifts are ignored
    if (existing.active === false) {
      continue;
    }

    const existDays = normalizeDaysOfWeek(existing.daysOfWeek);
    if (!existDays) continue;

    // Check if they share any days of the week
    const sharedDays = candDays.filter(day => existDays.includes(day));
    if (sharedDays.length === 0) {
      continue;
    }

    const existStart = parseTimeToMinutes(existing.startTime);
    const existEnd = parseTimeToMinutes(existing.endTime);
    if (existStart === null || existEnd === null) continue;

    // Check interval overlap
    if (Math.max(candStart, existStart) < Math.min(candEnd, existEnd)) {
      return {
        hasOverlap: true,
        conflictingShift: existing,
        sharedDays
      };
    }
  }

  return { hasOverlap: false, conflictingShift: null, sharedDays: [] };
}

module.exports = {
  parseTimeToMinutes,
  normalizeDaysOfWeek,
  validateShiftInput,
  checkShiftOverlap,
  DAY_MAP
};
