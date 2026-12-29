// Display helpers for calendar dates and timestamps.
//
// Date-only columns (`YYYY-MM-DD`) are calendar dates, not instants. Parsing them
// with `new Date("YYYY-MM-DD")` treats them as UTC midnight, which becomes the
// previous evening in America/New_York. Format those with timeZone UTC after
// building the UTC date from the parts.
//
// Real timestamps are shown in the business time zone.

import { isValidIsoDate, toLocalDate } from "./business-days";

/** Owner-facing timestamps use this zone unless a screen already has the calendar zone. */
export const DISPLAY_TIME_ZONE = "America/New_York";

const DATE_ONLY: Intl.DateTimeFormatOptions = { year: "numeric", month: "short", day: "numeric" };

function utcFromDateOnly(isoDate: string): Date {
  const [y, m, d] = isoDate.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

/** True when the value is a real `YYYY-MM-DD` calendar date. */
export function isDateOnly(value: string): boolean {
  return isValidIsoDate(value);
}

/**
 * Format a date-only value (`YYYY-MM-DD`) without shifting by the local offset.
 * A timestamp is not a date-only value; use `formatTimestampDate` for those.
 */
export function formatDateOnly(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = DATE_ONLY,
  empty = "Not recorded",
): string {
  if (!value) return empty;
  if (!isValidIsoDate(value)) return empty;
  return utcFromDateOnly(value).toLocaleDateString("en-US", { ...options, timeZone: "UTC" });
}

/** Calendar day of a timestamp in the given zone. Date-only values are returned unchanged. */
export function calendarDate(value: string | null | undefined, timeZone = DISPLAY_TIME_ZONE): string | null {
  if (!value) return null;
  if (isValidIsoDate(value)) return value;
  const instant = new Date(value);
  if (Number.isNaN(instant.getTime())) return null;
  try {
    return toLocalDate(instant, timeZone);
  } catch {
    return null;
  }
}

/** Format a timestamp as a calendar date in the business time zone. Date-only values stay on that day. */
export function formatTimestampDate(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = DATE_ONLY,
  empty = "Not recorded",
  timeZone = DISPLAY_TIME_ZONE,
): string {
  const day = calendarDate(value, timeZone);
  return day ? formatDateOnly(day, options, empty) : empty;
}

/**
 * Format either a date-only column or a timestamp for a screen.
 * Date-only values keep their calendar day. Timestamps use America/New_York.
 */
export function formatDisplayDate(
  value: string | null | undefined,
  options: Intl.DateTimeFormatOptions = DATE_ONLY,
  empty = "Not recorded",
  timeZone = DISPLAY_TIME_ZONE,
): string {
  if (!value) return empty;
  if (isValidIsoDate(value)) return formatDateOnly(value, options, empty);
  return formatTimestampDate(value, options, empty, timeZone);
}

/** Value for an `<input type="date">`. Date-only stays as-is; timestamps use the business day. */
export function dateInputValue(value: string | null | undefined, timeZone = DISPLAY_TIME_ZONE): string {
  return calendarDate(value, timeZone) ?? "";
}

/** Noon UTC on that calendar day, so America/New_York and UTC both still show the same date. */
export function timestampOnCalendarDay(isoDate: string): string {
  return `${isoDate}T12:00:00.000Z`;
}
