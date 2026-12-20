/**
 * Formats a Date as YYYY-MM-DD in UTC for HTML `<input type="date">` controls.
 */
export function toDateInputValue(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/**
 * Converts inclusive YYYY-MM-DD start and end inputs into full-day UTC ISO timestamps.
 */
export function buildUtcWindowRange(
  startDate: string,
  endDate: string,
): {
  windowStart: string;
  windowEnd: string;
} {
  return {
    windowStart: `${startDate}T00:00:00.000Z`,
    windowEnd: `${endDate}T23:59:59.999Z`,
  };
}
