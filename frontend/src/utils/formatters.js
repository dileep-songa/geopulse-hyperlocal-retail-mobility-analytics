/**
 * Dynamic date/time and display formatting helpers for GeoPulse frontend.
 */

const KNOWN_TIMEZONE_ABBR = {
  'Asia/Kolkata': 'IST',
  'Asia/Calcutta': 'IST',
  UTC: 'UTC',
  'Etc/UTC': 'UTC',
};

/**
 * Resolve a concise display abbreviation for an IANA timezone name.
 */
export function getTimezoneLabel(timezone = 'Asia/Kolkata') {
  const tz = timezone || 'Asia/Kolkata';
  if (KNOWN_TIMEZONE_ABBR[tz]) {
    return KNOWN_TIMEZONE_ABBR[tz];
  }
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      timeZoneName: 'short',
    }).formatToParts(new Date());
    return parts.find((p) => p.type === 'timeZoneName')?.value || tz;
  } catch {
    return tz;
  }
}

/**
 * Resolve normalized UTC offset string (`+HH:MM`, `-HH:MM`, or `Z`) for an IANA timezone.
 */
function getTimezoneOffsetString(referenceIsoDate, timezone = 'Asia/Kolkata') {
  if (timezone === 'UTC' || timezone === 'Etc/UTC') {
    return 'Z';
  }
  if (timezone === 'Asia/Kolkata' || timezone === 'Asia/Calcutta') {
    return '+05:30';
  }
  try {
    const probe = new Date(`${referenceIsoDate}T12:00:00Z`);
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      timeZoneName: 'longOffset',
    }).formatToParts(probe);
    const offsetRaw = parts.find((p) => p.type === 'timeZoneName')?.value || '';
    const match = offsetRaw.match(/GMT([+-]\d{2}:\d{2})/);
    if (match) return match[1];
    if (offsetRaw === 'GMT') return 'Z';
  } catch {
    // Fallback below if ICU/tz lookup fails
  }
  return '+05:30';
}

/**
 * Parse an API timestamp dynamically while preserving timezone correctness.
 * - Timestamps with an explicit offset (`Z`, `+05:30`, etc.) preserve that instant.
 * - Naive wall-clock strings (e.g. Snowflake `*_ist` TIMESTAMP_NTZ values like
 *   `"2026-11-16 08:00:07.600"`) are anchored explicitly to `timezone` rather than the
 *   browser's local timezone or UTC.
 */
export function parseObservationTimestamp(rawTimestamp, timezone = 'Asia/Kolkata') {
  if (!rawTimestamp) return null;
  if (rawTimestamp instanceof Date) {
    return Number.isNaN(rawTimestamp.getTime()) ? null : rawTimestamp;
  }

  const trimmed = String(rawTimestamp).trim();
  if (!trimmed) return null;

  const isoLike = trimmed.includes(' ') && !trimmed.includes('T')
    ? trimmed.replace(' ', 'T')
    : trimmed;

  const hasExplicitTz = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(isoLike);
  if (hasExplicitTz) {
    const normalized = isoLike.replace(/([+-]\d{2})(\d{2})$/, '$1:$2');
    const parsed = new Date(normalized);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const dateMatch = isoLike.match(/^(\d{4}-\d{2}-\d{2})(?:T(\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?))?$/);
  if (dateMatch) {
    const datePart = dateMatch[1];
    const timePart = dateMatch[2] || '00:00:00';
    const offset = getTimezoneOffsetString(datePart, timezone || 'Asia/Kolkata');
    const parsed = new Date(`${datePart}T${timePart}${offset}`);
    return Number.isNaN(parsed.getTime()) ? null : parsed;
  }

  const fallback = new Date(trimmed);
  return Number.isNaN(fallback.getTime()) ? null : fallback;
}

/**
 * Format a single observation timestamp into readable `"16 Nov 2026, 8:00 AM"` form.
 */
export function formatObservationTimestamp(
  rawTimestamp,
  timezone = 'Asia/Kolkata',
  { includeSeconds = false, includeTimezone = false } = {}
) {
  if (rawTimestamp == null || String(rawTimestamp).trim() === '') {
    return '—';
  }
  const tz = timezone || 'Asia/Kolkata';
  const parsed = parseObservationTimestamp(rawTimestamp, tz);
  if (!parsed) {
    return String(rawTimestamp);
  }

  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      ...(includeSeconds ? { second: '2-digit' } : {}),
      hour12: true,
      timeZone: tz,
    }).formatToParts(parsed);

    const map = Object.fromEntries(parts.map((p) => [p.type, p.value]));
    const hourNum = Number.parseInt(map.hour, 10);
    const displayHour = hourNum === 0 ? '12' : String(map.hour);
    const secondPart = includeSeconds && map.second ? `:${map.second}` : '';
    const period = (map.dayPeriod || '').toUpperCase();
    const base = `${map.day} ${map.month} ${map.year}, ${displayHour}:${map.minute}${secondPart} ${period}`.trim();

    return includeTimezone ? `${base} ${getTimezoneLabel(tz)}` : base;
  } catch {
    return String(rawTimestamp);
  }
}

/**
 * Format start/end API observation timestamps dynamically as:
 * `"<Day Mon Year, h:mm AM/PM> – <Day Mon Year, h:mm AM/PM> <TZ>"`.
 */
export function formatObservationWindow(
  startTimestamp,
  endTimestamp,
  timezone = 'Asia/Kolkata',
  { includeSeconds = false } = {}
) {
  const tz = timezone || 'Asia/Kolkata';
  const tzLabel = getTimezoneLabel(tz);
  const startFormatted = formatObservationTimestamp(startTimestamp, tz, {
    includeSeconds,
    includeTimezone: false,
  });
  const endFormatted = formatObservationTimestamp(endTimestamp, tz, {
    includeSeconds,
    includeTimezone: false,
  });

  if (startFormatted === '—' && endFormatted === '—') {
    return 'Unavailable';
  }
  if (endFormatted === '—') {
    return `${startFormatted} ${tzLabel}`;
  }
  if (startFormatted === '—') {
    return `${endFormatted} ${tzLabel}`;
  }
  return `${startFormatted} – ${endFormatted} ${tzLabel}`;
}
