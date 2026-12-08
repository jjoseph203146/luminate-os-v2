import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { CalendarConfig } from "@/platform/calendar/business-days";
import { MONTHLY_GOAL_CENTS } from "@/domains/money/rules";
import {
  bestStreak,
  buildOutreach,
  currentStreak,
  dayHit,
  followUpsDue,
  formatRate,
  nextCadenceDate,
  outcomeFlags,
  periodStart,
  rate,
  sumActivity,
  weekPace,
} from "./rules";
import type { OutreachFacts, OutreachLead, OutreachTally, OutreachTouch, TouchChannel } from "./types";

const calendar: CalendarConfig = {
  timeZone: "America/New_York",
  workingDays: [0, 1, 2, 3, 4, 5],
  holidays: new Set(["2026-12-25"]),
};

function lead(over: Partial<OutreachLead> = {}): OutreachLead {
  return {
    id: "11111111-1111-4111-8111-111111111111",
    businessName: "North Side Bakery",
    stage: "in_discussion",
    kind: "outbound",
    doNotContact: false,
    outreachChannel: "cold_call",
    createdOn: "2026-12-01",
    firstContactedOn: "2026-12-01",
    conversationOn: null,
    interestedOn: null,
    meetingBookedOn: null,
    meetingHeldOn: null,
    proposalOn: null,
    wonOn: null,
    closedAmount: null,
    monthlyPlanCents: null,
    clientId: null,
    followUpDate: null,
    nextStepOn: null,
    lastTouchOn: null,
    ...over,
  };
}

function touch(over: Partial<OutreachTouch> = {}): OutreachTouch {
  return {
    id: "t1",
    leadId: "11111111-1111-4111-8111-111111111111",
    channel: "cold_call",
    outcome: "no_answer",
    localDate: "2026-12-08",
    occurredAt: "2026-12-08T15:00:00.000Z",
    durationMinutes: null,
    isFollowUp: false,
    isReferralAsk: false,
    direction: "outbound",
    ...over,
  };
}

function tally(over: Partial<OutreachTally> = {}): OutreachTally {
  return {
    day: "2026-12-08",
    channel: "cold_call",
    attempts: 0,
    responses: 0,
    conversations: 0,
    positives: 0,
    followUps: 0,
    referralAsks: 0,
    posts: 0,
    prospectsResearched: 0,
    minutes: 0,
    ...over,
  };
}

function facts(over: Partial<OutreachFacts> = {}): OutreachFacts {
  return {
    today: "2026-12-08",
    timeZone: "America/New_York",
    generatedAt: "2026-12-08T18:00:00.000Z",
    tab: "overview",
    range: "all",
    grain: "week",
    cohort: "period",
    truncated: false,
    careMrrCents: null,
    leads: [],
    touches: [],
    tallies: [],
    payments: [],
    expenses: [],
    calendar,
    ...over,
  };
}

describe("outcome ladder", () => {
  it("maps each outcome to the derived flags", () => {
    for (const outcome of ["no_answer", "no_reply", "voicemail", "gatekeeper"] as const) {
      expect(outcomeFlags(outcome)).toEqual({ responded: false, reachedDm: false, conversation: false, positive: false });
    }
    for (const outcome of ["reached", "replied"] as const) {
      expect(outcomeFlags(outcome)).toEqual({ responded: true, reachedDm: true, conversation: false, positive: false });
    }
    for (const outcome of ["conversation", "not_interested"] as const) {
      expect(outcomeFlags(outcome)).toEqual({ responded: true, reachedDm: true, conversation: true, positive: false });
    }
    for (const outcome of ["interested", "meeting_booked"] as const) {
      expect(outcomeFlags(outcome)).toEqual({ responded: true, reachedDm: true, conversation: true, positive: true });
    }
    expect(outcomeFlags(null)).toEqual({ responded: false, reachedDm: false, conversation: false, positive: false });
  });
});

describe("rates", () => {
  it("uses an em dash, not 0%, when the denominator is zero", () => {
    expect(rate(0, 0)).toEqual({ percent: null, numerator: 0, denominator: 0, smallSample: false });
    expect(formatRate(rate(0, 0))).toBe("—");
  });
  it("shows the count beside the percent and tags a small sample", () => {
    const value = rate(1, 5);
    expect(value).toEqual({ percent: 20, numerator: 1, denominator: 5, smallSample: true });
    expect(formatRate(value)).toBe("20% (1 of 5)");
    expect(rate(9, 50).smallSample).toBe(false);
  });
});

describe("streak", () => {
  it("needs one warm message and either three calls or five DMs", () => {
    expect(dayHit({ warm: 1, calls: 3, dms: 0 })).toBe(true);
    expect(dayHit({ warm: 1, calls: 0, dms: 5 })).toBe(true);
    expect(dayHit({ warm: 1, calls: 2, dms: 4 })).toBe(false);
    expect(dayHit({ warm: 0, calls: 10, dms: 10 })).toBe(false);
  });
  it("skips Saturday and does not break the run", () => {
    // Thu Dec 3 and Fri Dec 4 hit. Sat Dec 5 is off. Sun Dec 6 has not hit yet.
    expect(currentStreak(new Set(["2026-12-03", "2026-12-04"]), "2026-12-06")).toBe(2);
    expect(currentStreak(new Set(["2026-12-04", "2026-12-06"]), "2026-12-06")).toBe(2);
  });
  it("does not count today as a miss before the day is over", () => {
    expect(currentStreak(new Set(["2026-12-07"]), "2026-12-08")).toBe(1);
    expect(currentStreak(new Set(["2026-12-07", "2026-12-08"]), "2026-12-08")).toBe(2);
  });
  it("keeps the best run when a later day misses", () => {
    expect(bestStreak(new Set(["2026-12-01", "2026-12-02", "2026-12-03"]), "2026-12-08", "2026-12-01")).toBe(3);
  });
});

describe("follow-ups", () => {
  const open = lead({ followUpDate: "2026-12-08", lastTouchOn: "2026-12-01" });
  it("leaves out do-not-contact, won, and lost leads", () => {
    const rows = followUpsDue(
      [
        lead({ id: "a", doNotContact: true, followUpDate: "2026-12-01" }),
        lead({ id: "b", stage: "won", followUpDate: "2026-12-01" }),
        lead({ id: "c", stage: "lost", followUpDate: "2026-12-01" }),
        lead({ id: "d", followUpDate: "2026-12-07" }),
      ],
      [],
      "2026-12-08",
      calendar,
    );
    expect(rows.map((row) => row.id)).toEqual(["d"]);
    expect(rows[0]).toMatchObject({ bucket: "overdue", href: "/growth?lead=d" });
  });
  it("schedules +2, +5, and +10 business days and skips the holiday", () => {
    expect(nextCadenceDate("2026-12-23", 0, calendar)).toBe("2026-12-27");
    expect(nextCadenceDate("2026-12-23", 1, calendar)).toBe("2026-12-30");
    const rows = followUpsDue(
      [lead({ followUpDate: null })],
      [touch({ outcome: "no_answer", localDate: "2026-12-23", occurredAt: "2026-12-23T15:00:00.000Z" })],
      "2026-12-27",
      calendar,
    );
    expect(rows.map((row) => row.dueOn)).toContain("2026-12-27");
    expect(rows[0]?.bucket).toBe("today");
  });
  it("drops the cadence once the last touch was answered", () => {
    const rows = followUpsDue(
      [open],
      [touch({ outcome: "interested", localDate: "2026-12-08", occurredAt: "2026-12-08T15:00:00.000Z" })],
      "2026-12-08",
      calendar,
    );
    expect(rows.map((row) => row.dueOn)).toEqual(["2026-12-08"]);
  });
});

describe("activity merge", () => {
  it("adds each touch and each tally once, and keeps posts out of touchpoints", () => {
    const totals = sumActivity(
      [
        touch({ id: "a", channel: "cold_call" }),
        touch({ id: "b", channel: "cold_call", isFollowUp: true, outcome: "reached" }),
        touch({ id: "c", channel: "instagram_dm", direction: "inbound", outcome: "replied" }),
      ],
      [
        tally({ channel: "cold_call", attempts: 3, responses: 1 }),
        tally({ channel: "facebook_post", posts: 2, attempts: 9 }),
        tally({ channel: "referral", attempts: 4, referralAsks: 4 }),
      ],
    );
    expect(totals.attempts).toBe(2 + 3 + 4);
    expect(totals.calls).toBe(5);
    expect(totals.touchpoints).toBe(9);
    expect(totals.posts).toBe(2);
    expect(totals.followUpTouches).toBe(1);
    expect(totals.followUpResponded).toBe(1);
    expect(totals.referralAsks).toBe(4);
    expect(totals.responded).toBe(1 + 1);
  });
});

describe("the outreach model", () => {
  const won = lead({
    id: "won",
    stage: "won",
    outreachChannel: "referral",
    firstContactedOn: "2026-11-01",
    conversationOn: "2026-11-02",
    interestedOn: "2026-11-03",
    meetingBookedOn: "2026-11-04",
    meetingHeldOn: "2026-11-05",
    proposalOn: "2026-11-06",
    wonOn: "2026-10-20",
    closedAmount: 750,
    monthlyPlanCents: 5000,
    clientId: "22222222-2222-4222-8222-222222222222",
    createdOn: "2026-11-01",
  });

  it("keeps a period cohort separate from revenue dated on won_at", () => {
    const model = buildOutreach(facts({
      range: "4w",
      cohort: "period",
      leads: [won, lead({ id: "new", firstContactedOn: "2026-12-02", createdOn: "2026-12-02", conversationOn: "2026-12-03" })],
      touches: [touch({ leadId: "new", outcome: "conversation", localDate: "2026-12-02", occurredAt: "2026-12-02T15:00:00.000Z", durationMinutes: 10 })],
    }));
    expect(model.funnel.steps.map((step) => step.count)).toEqual([1, 1, 0, 0, 0, 0, 0]);
    expect(model.revenue.wins).toBe(0);
    expect(model.revenue.closedCents).toBeNull();
    expect(model.revenue.paidCents).toBe(0);
    const allTime = buildOutreach(facts({
      cohort: "all",
      leads: [won],
      payments: [{ clientId: won.clientId as string, amount: 350, status: "paid" }],
    }));
    expect(allTime.funnel.steps.map((step) => step.count)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    expect(allTime.funnel.closeRate.percent).toBe(100);
    expect(allTime.funnel.prospectToClient).toMatchObject({ percent: 100, numerator: 1, denominator: 1 });
    expect(allTime.revenue.closedCents).toBe(75000);
    expect(allTime.revenue.averageCents).toBe(75000);
    expect(allTime.revenue.paidCents).toBe(35000);
    expect(allTime.revenue.newMrrCents).toBe(5000);
    expect(allTime.counts.wins).toBe(1);
  });

  it("does not treat a missing closed amount as zero dollars", () => {
    const model = buildOutreach(facts({
      leads: [lead({ id: "w", stage: "won", wonOn: "2026-12-01", closedAmount: null, firstContactedOn: "2026-11-01" })],
    }));
    expect(model.revenue.closedCents).toBeNull();
    expect(model.revenue.averageCents).toBeNull();
    expect(model.revenue.unvaluedWins).toBe(1);
  });

  it("uses the $1,000 care goal and leaves MRR unavailable when Stripe was not read", () => {
    expect(MONTHLY_GOAL_CENTS).toBe(100_000);
    const empty = buildOutreach(facts({ careMrrCents: null }));
    expect(empty.goal).toMatchObject({ goalCents: 100_000, percent: null, remainingCents: null });
    const halfway = buildOutreach(facts({ careMrrCents: 50_000 }));
    expect(halfway.goal).toMatchObject({ percent: 50, remainingCents: 50_000, mrrCents: 50_000 });
    const none = buildOutreach(facts({ careMrrCents: 0 }));
    expect(none.goal.percent).toBe(0);
  });

  it("labels hours as estimated until a day has a minute block, and as not tracked without expenses", () => {
    const estimated = buildOutreach(facts({
      leads: [lead({ id: "w", stage: "won", wonOn: "2026-12-08", closedAmount: 750, firstContactedOn: "2026-12-01", outreachChannel: "cold_call" })],
      touches: [touch({ durationMinutes: 30, localDate: "2026-12-08" })],
    }));
    expect(estimated.efficiency.needsHours).toBe(false);
    expect(estimated.efficiency.hoursEstimated).toBe(true);
    expect(estimated.efficiency.perHourCents).toBe(150000);
    expect(estimated.efficiency.costPerLeadCents).toBeNull();
    const blocked = buildOutreach(facts({
      leads: [lead({ id: "w", stage: "won", wonOn: "2026-12-08", closedAmount: 600, firstContactedOn: "2026-12-01" })],
      touches: [touch({ durationMinutes: 30, localDate: "2026-12-08" })],
      tallies: [tally({ channel: "block", minutes: 60 })],
    }));
    expect(blocked.efficiency.hoursEstimated).toBe(false);
    expect(blocked.efficiency.perHourCents).toBe(60000);
    const tracked = buildOutreach(facts({
      leads: [lead(), lead({ id: "w", stage: "won", wonOn: "2026-12-02", closedAmount: 750, firstContactedOn: "2026-12-01" })],
      expenses: [{ amount: 40, expenseDate: "2026-12-03" }],
    }));
    expect(tracked.efficiency.costPerLeadCents).toBe(2000);
    expect(tracked.efficiency.costPerAcquisitionCents).toBe(4000);
  });

  it("filters the cold tab to cold channels and still excludes do-not-contact from follow-ups", () => {
    const model = buildOutreach(facts({
      tab: "cold",
      leads: [
        lead({ id: "cold", outreachChannel: "cold_call" }),
        lead({ id: "warm", outreachChannel: "warm_network", followUpDate: "2026-12-08" }),
        lead({ id: "skip", doNotContact: true, followUpDate: "2026-12-01", outreachChannel: "cold_call", firstContactedOn: null }),
      ],
      touches: [
        touch({ id: "c", leadId: "cold", channel: "cold_call" as TouchChannel }),
        touch({ id: "w", leadId: "warm", channel: "warm_network", localDate: "2026-12-08" }),
      ],
    }));
    expect(model.activity.calls).toBe(1);
    expect(model.activity.warm).toBe(0);
    expect(model.prospectsContacted).toBe(1);
    expect(model.followUps.rows.map((row) => row.id)).toEqual(["warm", "cold"]);
    expect(model.followUps.rows.map((row) => row.id)).not.toContain("skip");
  });

  it("starts a four-week range on Sunday", () => {
    expect(periodStart("2026-12-08", "4w")).toBe("2026-11-15");
    expect(periodStart("2026-12-08", "7d")).toBe("2026-12-02");
    expect(periodStart("2026-12-08", "all")).toBeNull();
    expect(weekPace("2026-12-08", calendar)).toBeGreaterThan(0);
    expect(weekPace("2026-12-05", calendar)).toBe(1);
  });
});

describe("migration SQL", () => {
  const outreach = readFileSync("supabase/migrations/0012_outreach_metrics.sql", "utf8");
  const price = readFileSync("supabase/migrations/0013_care_plan_price_fix.sql", "utf8");

  it("keeps 0012 additive and does not touch leads_status_check", () => {
    expect(outreach).toMatch(/do_not_contact boolean not null default false/);
    expect(outreach).toMatch(/voided_at timestamptz/);
    expect(outreach).toMatch(/create table if not exists public\.outreach_tallies/);
    expect(outreach).toMatch(/grant update \(voided_at\)/);
    expect(outreach).toMatch(/Do not drop or edit leads_status_check/);
    expect(outreach).not.toMatch(/drop constraint if exists leads_status_check/);
    expect(outreach).toMatch(/user_role\(\) = 'admin'/);
  });

  it("changes Professional from 4900 to 5000 only while it is still 4900", () => {
    expect(price).toMatch(/set monthly_price_cents = 5000/);
    expect(price).toMatch(/code = 'professional'/);
    expect(price).toMatch(/monthly_price_cents = 4900/);
    expect(price).toMatch(/Does not update care_agreements/);
    expect(price).not.toMatch(/update public\.care_agreements/);
  });
});
