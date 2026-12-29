import { describe, expect, it } from "vitest";
import {
  calendarDate,
  dateInputValue,
  formatDateOnly,
  formatDisplayDate,
  formatTimestampDate,
  timestampOnCalendarDay,
} from "./dates";

describe("formatDateOnly", () => {
  it("keeps the calendar day in a negative-offset zone", () => {
    expect(formatDateOnly("2026-11-28")).toBe("Nov 28, 2026");
    expect(formatDateOnly("2026-10-11")).toBe("Oct 11, 2026");
  });
  it("does not shift month or year boundaries", () => {
    expect(formatDateOnly("2026-01-01")).toBe("Jan 1, 2026");
    expect(formatDateOnly("2026-12-31")).toBe("Dec 31, 2026");
    expect(formatDateOnly("2026-03-01")).toBe("Mar 1, 2026");
    expect(formatDateOnly("2024-02-29")).toBe("Feb 29, 2024");
  });
  it("returns the empty label for blank or impossible values", () => {
    expect(formatDateOnly(null)).toBe("Not recorded");
    expect(formatDateOnly("")).toBe("Not recorded");
    expect(formatDateOnly("2026-02-31")).toBe("Not recorded");
  });
  it("does not treat a UTC-midnight parse as the display path", () => {
    // The bug: new Date("2026-11-28") is 2026-11-28T00:00:00Z, which is Nov 27 in New York.
    const shifted = new Date("2026-11-28").toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
      timeZone: "America/New_York",
    });
    expect(shifted).toBe("Nov 27, 2026");
    expect(formatDateOnly("2026-11-28")).toBe("Nov 28, 2026");
  });
});

describe("timestamps", () => {
  it("shows a late-evening UTC instant on the previous New York day", () => {
    expect(calendarDate("2026-11-28T03:30:00.000Z")).toBe("2026-11-27");
    expect(formatTimestampDate("2026-11-28T03:30:00.000Z")).toBe("Nov 27, 2026");
  });
  it("keeps a date-only value on its own day", () => {
    expect(calendarDate("2026-11-28")).toBe("2026-11-28");
    expect(formatDisplayDate("2026-11-28")).toBe("Nov 28, 2026");
    expect(formatDisplayDate("2026-10-11")).toBe("Oct 11, 2026");
  });
  it("round-trips date inputs without shifting", () => {
    expect(dateInputValue("2026-11-28")).toBe("2026-11-28");
    expect(dateInputValue("2026-01-01")).toBe("2026-01-01");
    expect(dateInputValue("2026-12-31T03:30:00.000Z")).toBe("2026-12-30");
    expect(dateInputValue(timestampOnCalendarDay("2026-11-28"))).toBe("2026-11-28");
  });
});
