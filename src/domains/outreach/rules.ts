// Pure outreach metrics. One implementation, shared by every sub-tab. No database.
import { addBusinessDays, addCalendarDays, dayOfWeek, type CalendarConfig } from "@/platform/calendar/business-days";
import { MONTHLY_GOAL_CENTS } from "@/domains/money/rules";
import {
  BLOCK_CHANNEL,
  CHANNEL_CHART,
  CHANNEL_LABEL,
  COLD_CHANNELS,
  OUTCOME_LABEL,
  POST_CHANNELS,
  TOUCH_CHANNELS,
  WARM_CHANNELS,
  type ChannelRow,
  type ChartRow,
  type ChartSeries,
  type FollowUpRow,
  type FunnelStep,
  type Outcome,
  type OutcomeFlags,
  type OutreachCohort,
  type OutreachFacts,
  type OutreachGrain,
  type OutreachLead,
  type OutreachModel,
  type OutreachRange,
  type OutreachTab,
  type OutreachTally,
  type OutreachTouch,
  type Rate,
  type TargetRow,
  type TouchChannel,
} from "./types";

const SMALL_SAMPLE = 20;
const CADENCE_DAYS = [2, 5, 10] as const;
const DAY_MS = 86_400_000;

export const WEEKLY_TARGET_DEFS: { key: string; label: string; note: string; min: number; max: number; tabs: readonly OutreachTab[] }[] = [
  { key: "calls", label: "Calls", note: "Experimental", min: 40, max: 50, tabs: ["overview", "cold"] },
  { key: "coldDms", label: "Cold DMs", note: "Instagram and Facebook", min: 40, max: 50, tabs: ["overview", "cold"] },
  { key: "warm", label: "Warm messages", note: "Includes referral asks", min: 15, max: 15, tabs: ["overview", "warm"] },
  { key: "referralAsks", label: "Referral asks", note: "Included in warm messages", min: 5, max: 5, tabs: ["overview", "warm"] },
  { key: "fbPosts", label: "Facebook posts", note: "Experimental", min: 1, max: 1, tabs: ["overview", "marketing"] },
  { key: "igPosts", label: "Instagram posts", note: "Experimental", min: 1, max: 2, tabs: ["overview", "marketing"] },
  { key: "researched", label: "Prospects researched", note: "Experimental", min: 30, max: 40, tabs: ["overview", "marketing"] },
  { key: "conversations", label: "Conversations", note: "Experimental", min: 10, max: 15, tabs: ["overview", "pipeline"] },
  { key: "proposals", label: "Proposals", note: "Experimental", min: 3, max: 5, tabs: ["overview", "pipeline"] },
  { key: "clients", label: "New clients", note: "Won in the app", min: 1, max: 2, tabs: ["overview", "pipeline"] },
];

const EMPTY_FLAGS: OutcomeFlags = { responded: false, reachedDm: false, conversation: false, positive: false };

/** Derived flags for one outcome. Unknown and missing outcomes count as no engagement. */
export function outcomeFlags(outcome: Outcome | string | null | undefined): OutcomeFlags {
  switch (outcome) {
    case "reached":
    case "replied":
      return { responded: true, reachedDm: true, conversation: false, positive: false };
    case "conversation":
    case "not_interested":
      return { responded: true, reachedDm: true, conversation: true, positive: false };
    case "interested":
    case "meeting_booked":
      return { responded: true, reachedDm: true, conversation: true, positive: true };
    default:
      return EMPTY_FLAGS;
  }
}

/** Whole percent. A zero denominator is null, so the screen shows an em dash rather than 0%. */
export function rate(numerator: number, denominator: number): Rate {
  if (denominator <= 0) return { percent: null, numerator, denominator: 0, smallSample: false };
  return {
    percent: Math.round((numerator / denominator) * 100),
    numerator,
    denominator,
    smallSample: denominator < SMALL_SAMPLE,
  };
}

export function formatRate(value: Rate): string {
  if (value.percent === null) return "—";
  return `${value.percent}% (${value.numerator} of ${value.denominator})`;
}

export function sundayOf(iso: string): string {
  return addCalendarDays(iso, -dayOfWeek(iso));
}

/** Inclusive start of the selected range. Null means all time. Week ranges start on Sunday. */
export function periodStart(today: string, range: OutreachRange): string | null {
  if (range === "all") return null;
  if (range === "7d") return addCalendarDays(today, -6);
  const weeks = range === "4w" ? 4 : 12;
  return addCalendarDays(sundayOf(today), -(weeks - 1) * 7);
}

export function inPeriod(day: string | null, start: string | null, end: string): boolean {
  if (!day || day > end) return false;
  return start === null || day >= start;
}

export function calendarDaysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

export function isTouchChannel(value: string | null | undefined): value is TouchChannel {
  return !!value && (TOUCH_CHANNELS as readonly string[]).includes(value);
}

export function isColdChannel(channel: TouchChannel): boolean {
  return (COLD_CHANNELS as readonly string[]).includes(channel);
}

export function isWarmChannel(channel: TouchChannel): boolean {
  return (WARM_CHANNELS as readonly string[]).includes(channel);
}

/** A day hits the minimum with at least one warm message and either 3 calls or 5 DMs. */
export function dayHit(counts: { warm: number; calls: number; dms: number }): boolean {
  return counts.warm >= 1 && (counts.calls >= 3 || counts.dms >= 5);
}

function isSaturday(iso: string): boolean {
  return dayOfWeek(iso) === 6;
}

/**
 * Consecutive hit days ending today, or yesterday when today has not hit yet.
 * Saturday is skipped. It is never a miss and it never breaks the run.
 */
export function currentStreak(hitDates: ReadonlySet<string>, today: string): number {
  let cursor = today;
  if (isSaturday(today) || !hitDates.has(today)) cursor = addCalendarDays(today, -1);
  let streak = 0;
  for (let guard = 0; guard < 4000; guard++) {
    if (isSaturday(cursor)) {
      cursor = addCalendarDays(cursor, -1);
      continue;
    }
    if (!hitDates.has(cursor)) break;
    streak += 1;
    cursor = addCalendarDays(cursor, -1);
  }
  return streak;
}

/** Longest hit run from `firstDate` through today. Saturday does not break it. */
export function bestStreak(hitDates: ReadonlySet<string>, today: string, firstDate: string | null): number {
  if (!firstDate || firstDate > today) return currentStreak(hitDates, today);
  let best = 0;
  let run = 0;
  let cursor = firstDate;
  for (let guard = 0; cursor <= today && guard < 4000; guard++) {
    if (isSaturday(cursor)) {
      cursor = addCalendarDays(cursor, 1);
      continue;
    }
    const pendingToday = cursor === today && !hitDates.has(cursor);
    if (pendingToday) break;
    if (hitDates.has(cursor)) {
      run += 1;
      if (run > best) best = run;
    } else {
      run = 0;
    }
    cursor = addCalendarDays(cursor, 1);
  }
  return Math.max(best, currentStreak(hitDates, today));
}

export function streakDots(hitDates: ReadonlySet<string>, today: string): { date: string; state: "hit" | "miss" | "off" | "pending" }[] {
  const dots = [];
  for (let i = 27; i >= 0; i--) {
    const date = addCalendarDays(today, -i);
    const state: "hit" | "miss" | "off" | "pending" = isSaturday(date) ? "off" : date === today && !hitDates.has(date) ? "pending" : hitDates.has(date) ? "hit" : "miss";
    dots.push({ date, state });
  }
  return dots;
}

/** Share of the Sun–Sat week that should be done by today. Saturday and non-working days are not in the pace. */
export function weekPace(today: string, calendar: CalendarConfig): number {
  const start = sundayOf(today);
  const days: string[] = [];
  for (let i = 0; i < 7; i++) {
    const date = addCalendarDays(start, i);
    if (isSaturday(date)) continue;
    if (!calendar.workingDays.includes(dayOfWeek(date)) || calendar.holidays.has(date)) continue;
    days.push(date);
  }
  if (days.length === 0) return 1;
  return days.filter((date) => date <= today).length / days.length;
}

interface Bucket {
  attempts: number;
  reached: number;
  responded: number;
  conversations: number;
  positives: number;
  followUpTouches: number;
  followUpResponded: number;
  calls: number;
  igDms: number;
  fbDms: number;
  warmMessages: number;
  referralAsks: number;
  posts: number;
  fbPosts: number;
  igPosts: number;
  prospectsResearched: number;
  touchpoints: number;
  minutes: number;
  blockMinutes: number;
}

function emptyBucket(): Bucket {
  return {
    attempts: 0,
    reached: 0,
    responded: 0,
    conversations: 0,
    positives: 0,
    followUpTouches: 0,
    followUpResponded: 0,
    calls: 0,
    igDms: 0,
    fbDms: 0,
    warmMessages: 0,
    referralAsks: 0,
    posts: 0,
    fbPosts: 0,
    igPosts: 0,
    prospectsResearched: 0,
    touchpoints: 0,
    minutes: 0,
    blockMinutes: 0,
  };
}

function addTouch(bucket: Bucket, touch: OutreachTouch): void {
  if (touch.direction === "inbound") return;
  const flags = outcomeFlags(touch.outcome);
  bucket.attempts += 1;
  bucket.touchpoints += 1;
  if (flags.reachedDm) bucket.reached += 1;
  if (flags.responded) bucket.responded += 1;
  if (flags.conversation) bucket.conversations += 1;
  if (flags.positive) bucket.positives += 1;
  if (touch.isFollowUp) {
    bucket.followUpTouches += 1;
    if (flags.responded) bucket.followUpResponded += 1;
  }
  if (touch.channel === "cold_call") bucket.calls += 1;
  if (touch.channel === "instagram_dm") bucket.igDms += 1;
  if (touch.channel === "facebook_dm") bucket.fbDms += 1;
  if (touch.channel === "warm_network" || touch.channel === "referral") bucket.warmMessages += 1;
  if (touch.isReferralAsk || touch.channel === "referral") bucket.referralAsks += 1;
  if (touch.durationMinutes) bucket.minutes += touch.durationMinutes;
}

function addTally(bucket: Bucket, tally: OutreachTally): void {
  if (tally.channel === BLOCK_CHANNEL) {
    bucket.blockMinutes += tally.minutes;
    return;
  }
  if ((POST_CHANNELS as readonly string[]).includes(tally.channel)) {
    bucket.posts += tally.posts;
    if (tally.channel === "facebook_post") bucket.fbPosts += tally.posts;
    if (tally.channel === "instagram_post") bucket.igPosts += tally.posts;
    bucket.prospectsResearched += tally.prospectsResearched;
    bucket.minutes += tally.minutes;
    return;
  }
  if (!isTouchChannel(tally.channel)) return;
  bucket.attempts += tally.attempts;
  bucket.touchpoints += tally.attempts;
  bucket.reached += tally.responses;
  bucket.responded += tally.responses;
  bucket.conversations += tally.conversations;
  bucket.positives += tally.positives;
  bucket.prospectsResearched += tally.prospectsResearched;
  bucket.minutes += tally.minutes;
  if (tally.channel === "cold_call") bucket.calls += tally.attempts;
  if (tally.channel === "instagram_dm") bucket.igDms += tally.attempts;
  if (tally.channel === "facebook_dm") bucket.fbDms += tally.attempts;
  if (tally.channel === "warm_network" || tally.channel === "referral") bucket.warmMessages += tally.attempts;
  if (tally.channel === "referral") bucket.referralAsks += Math.max(tally.attempts, tally.referralAsks);
  else bucket.referralAsks += tally.referralAsks;
}

/**
 * Touches and tallies are added once each. They are different events: a tally is only for
 * touches that were not logged on a lead. Posts and the minute block are not touchpoints.
 * A follow-up touch counts once as an attempt and once as a follow-up.
 */
export function sumActivity(touches: readonly OutreachTouch[], tallies: readonly OutreachTally[]): Bucket {
  const bucket = emptyBucket();
  for (const touch of touches) addTouch(bucket, touch);
  for (const tally of tallies) addTally(bucket, tally);
  return bucket;
}

function leadInTab(lead: OutreachLead, tab: OutreachTab): boolean {
  if (tab === "overview" || tab === "pipeline") return true;
  if (tab === "marketing") return lead.outreachChannel ? lead.outreachChannel === "inbound_post" : lead.kind === "inbound";
  if (!lead.outreachChannel) return false;
  if (tab === "cold") return isColdChannel(lead.outreachChannel);
  return isWarmChannel(lead.outreachChannel);
}

function touchInTab(channel: TouchChannel, tab: OutreachTab): boolean {
  if (tab === "overview" || tab === "pipeline") return true;
  if (tab === "marketing") return channel === "inbound_post";
  if (tab === "cold") return isColdChannel(channel);
  return isWarmChannel(channel);
}

function tallyInTab(channel: string, tab: OutreachTab): boolean {
  if (channel === BLOCK_CHANNEL) return tab === "overview" || tab === "pipeline";
  if ((POST_CHANNELS as readonly string[]).includes(channel)) return tab === "overview" || tab === "marketing" || tab === "pipeline";
  if (!isTouchChannel(channel)) return false;
  return touchInTab(channel, tab);
}

function median(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const lo = sorted[mid - 1];
  const hi = sorted[mid];
  if (hi === undefined) return null;
  return sorted.length % 2 === 1 ? hi : ((lo ?? hi) + hi) / 2;
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((sum, n) => sum + n, 0) / values.length;
}

interface HourResult {
  minutes: number;
  estimated: boolean;
}

/** Block minutes win for a day. Otherwise touch minutes plus tally minutes, and the figure is estimated. */
export function hoursFor(days: readonly string[], touches: readonly OutreachTouch[], tallies: readonly OutreachTally[]): HourResult {
  const block = new Map<string, number>();
  const fallback = new Map<string, number>();
  for (const tally of tallies) {
    if (!days.includes(tally.day)) continue;
    if (tally.channel === BLOCK_CHANNEL) block.set(tally.day, (block.get(tally.day) ?? 0) + tally.minutes);
    else fallback.set(tally.day, (fallback.get(tally.day) ?? 0) + tally.minutes);
  }
  for (const touch of touches) {
    if (touch.direction === "inbound" || !days.includes(touch.localDate) || !touch.durationMinutes) continue;
    fallback.set(touch.localDate, (fallback.get(touch.localDate) ?? 0) + touch.durationMinutes);
  }
  let minutes = 0;
  let estimated = false;
  const seen = new Set<string>([...block.keys(), ...fallback.keys()]);
  for (const day of seen) {
    const blocked = block.get(day) ?? 0;
    if (blocked > 0) minutes += blocked;
    else {
      const other = fallback.get(day) ?? 0;
      if (other > 0) {
        minutes += other;
        estimated = true;
      }
    }
  }
  return { minutes, estimated };
}

function perHourCents(closedCents: number | null, minutes: number): number | null {
  if (closedCents === null || minutes <= 0) return null;
  return Math.round(closedCents / (minutes / 60));
}

function unanswered(outcome: Outcome | null): boolean {
  return !outcomeFlags(outcome).responded;
}

/**
 * Follow-ups due today, overdue, or in the next 7 days.
 * Lost, Won, and do-not-contact leads are left out. Names are not hard-coded.
 * An open outbound lead with an unanswered last touch is also due on the +2, +5, +10 business-day cadence.
 */
export function followUpsDue(
  leads: readonly OutreachLead[],
  touches: readonly OutreachTouch[],
  today: string,
  calendar: CalendarConfig,
): FollowUpRow[] {
  const byLead = new Map<string, OutreachTouch[]>();
  for (const touch of touches) {
    if (touch.direction === "inbound") continue;
    const list = byLead.get(touch.leadId) ?? [];
    list.push(touch);
    byLead.set(touch.leadId, list);
  }
  const horizon = addCalendarDays(today, 7);
  const rows: FollowUpRow[] = [];
  for (const lead of leads) {
    if (lead.doNotContact || lead.stage === "won" || lead.stage === "lost") continue;
    const dates: string[] = [];
    if (lead.followUpDate) dates.push(lead.followUpDate);
    if (lead.nextStepOn) dates.push(lead.nextStepOn);
    const mine = (byLead.get(lead.id) ?? []).sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));
    const latest = mine[0];
    if (latest && unanswered(latest.outcome) && lead.kind !== "inbound") {
      for (const step of CADENCE_DAYS) dates.push(addBusinessDays(latest.localDate, step, calendar));
    }
    const due = dates.filter((date) => date <= horizon).sort()[0];
    if (!due) continue;
    const anchor = latest?.localDate ?? lead.lastTouchOn;
    rows.push({
      id: lead.id,
      businessName: lead.businessName,
      channelLabel: lead.outreachChannel ? CHANNEL_LABEL[lead.outreachChannel] : "No channel",
      lastOutcomeLabel: latest?.outcome ? OUTCOME_LABEL[latest.outcome] : "No outcome",
      daysSinceTouch: anchor ? calendarDaysBetween(anchor, today) : null,
      dueOn: due,
      bucket: due < today ? "overdue" : due === today ? "today" : "upcoming",
      href: `/growth?lead=${lead.id}`,
    });
  }
  const order = { overdue: 0, today: 1, upcoming: 2 } as const;
  return rows.sort((a, b) => order[a.bucket] - order[b.bucket] || a.dueOn.localeCompare(b.dueOn) || a.businessName.localeCompare(b.businessName));
}

/** Next cadence date after an unanswered touch, for a new follow-up when the lead has none. */
export function nextCadenceDate(touchDate: string, priorFollowUps: number, calendar: CalendarConfig): string {
  const step = CADENCE_DAYS[Math.min(priorFollowUps, CADENCE_DAYS.length - 1)] ?? 10;
  return addBusinessDays(touchDate, step, calendar);
}

function winsIn(leads: readonly OutreachLead[], start: string | null, end: string): OutreachLead[] {
  return leads.filter((lead) => lead.stage === "won" && inPeriod(lead.wonOn, start, end));
}

function closedCentsOf(wins: readonly OutreachLead[]): { cents: number | null; unvalued: number } {
  const valued = wins.filter((lead) => lead.closedAmount !== null);
  if (valued.length === 0) return { cents: null, unvalued: wins.length };
  const cents = Math.round(valued.reduce((sum, lead) => sum + (lead.closedAmount ?? 0), 0) * 100);
  return { cents, unvalued: wins.length - valued.length };
}

function funnelOf(leads: readonly OutreachLead[]): { steps: FunnelStep[]; closeRate: Rate; prospectToClient: Rate } {
  const contacted = leads.filter((lead) => lead.firstContactedOn);
  const steps: { key: string; label: string; count: number }[] = [
    { key: "contacted", label: "Contacted", count: contacted.length },
    { key: "conversation", label: "Conversation", count: contacted.filter((lead) => lead.conversationOn).length },
    { key: "interested", label: "Interested", count: contacted.filter((lead) => lead.interestedOn).length },
    { key: "meeting_booked", label: "Meeting booked", count: contacted.filter((lead) => lead.meetingBookedOn).length },
    { key: "meeting_held", label: "Meeting held", count: contacted.filter((lead) => lead.meetingHeldOn).length },
    { key: "proposal", label: "Proposal sent", count: contacted.filter((lead) => lead.proposalOn).length },
    { key: "won", label: "Won", count: contacted.filter((lead) => lead.stage === "won" && lead.wonOn).length },
  ];
  const first = steps[0]?.count ?? 0;
  const detailed: FunnelStep[] = steps.map((step, index) => {
    const previous = index === 0 ? step.count : (steps[index - 1]?.count ?? 0);
    return {
      ...step,
      ofPrevious: index === 0 || previous === 0 ? null : Math.round((step.count / previous) * 100),
      ofContacted: first === 0 ? null : Math.round((step.count / first) * 100),
    };
  });
  const proposals = steps.find((step) => step.key === "proposal")?.count ?? 0;
  const won = steps.find((step) => step.key === "won")?.count ?? 0;
  return { steps: detailed, closeRate: rate(won, proposals), prospectToClient: rate(won, first) };
}

function seriesFor(tab: OutreachTab, bucketHas: (key: string) => boolean): ChartSeries[] {
  const row = (key: TouchChannel | "facebook_post" | "instagram_post"): ChartSeries => ({
    key,
    label: CHANNEL_LABEL[key],
    token: CHANNEL_CHART[key],
  });
  if (tab === "cold") {
    const keys: TouchChannel[] = ["cold_call", "instagram_dm", "facebook_dm"];
    if (bucketHas("email")) keys.push("email");
    if (bucketHas("walk_in")) keys.push("walk_in");
    return keys.map(row);
  }
  if (tab === "warm") return [row("warm_network"), row("referral")];
  if (tab === "marketing") return [row("facebook_post"), row("instagram_post"), row("inbound_post")];
  const keys: (TouchChannel | "facebook_post" | "instagram_post")[] = ["cold_call", "instagram_dm", "facebook_dm", "warm_network", "referral", "inbound_post"];
  if (bucketHas("email")) keys.push("email");
  if (bucketHas("walk_in")) keys.push("walk_in");
  return keys.map(row);
}

function barValue(tab: OutreachTab, touch: OutreachTouch, key: string): number {
  if (touch.direction === "inbound") return 0;
  if (key === "referral" && tab === "warm") {
    if (touch.channel === "referral") return 1;
    if (touch.isReferralAsk && touch.channel !== "warm_network") return 1;
    return 0;
  }
  return touch.channel === key ? 1 : 0;
}

function barsFor(
  tab: OutreachTab,
  grain: OutreachGrain,
  start: string | null,
  end: string,
  touches: readonly OutreachTouch[],
  tallies: readonly OutreachTally[],
): { series: ChartSeries[]; bars: ChartRow[] } {
  const present = new Set<string>();
  for (const touch of touches) {
    if (touch.channel === "email" || touch.channel === "walk_in") present.add(touch.channel);
  }
  for (const tally of tallies) {
    if (tally.channel === "email" || tally.channel === "walk_in") {
      if (tally.attempts > 0) present.add(tally.channel);
    }
  }
  const series = seriesFor(tab, (key) => present.has(key));
  const buckets = new Map<string, ChartRow>();
  const ensure = (day: string) => {
    const key = grain === "week" ? sundayOf(day) : day;
    let row = buckets.get(key);
    if (!row) {
      row = { label: key, values: {} };
      buckets.set(key, row);
    }
    return row;
  };
  for (const touch of touches) {
    if (touch.direction === "inbound" || !inPeriod(touch.localDate, start, end)) continue;
    const row = ensure(touch.localDate);
    for (const item of series) row.values[item.key] = (row.values[item.key] ?? 0) + barValue(tab, touch, item.key);
  }
  for (const tally of tallies) {
    if (!inPeriod(tally.day, start, end)) continue;
    const row = ensure(tally.day);
    for (const item of series) {
      let add = 0;
      if (item.key === "facebook_post" || item.key === "instagram_post") add = tally.channel === item.key ? tally.posts : 0;
      else if (item.key === "referral" && tally.channel === "referral") add = Math.max(tally.attempts, tally.referralAsks);
      else if (item.key === "referral" && tab === "warm") add = tally.referralAsks;
      else if (tally.channel === item.key) add = tally.attempts;
      if (add) row.values[item.key] = (row.values[item.key] ?? 0) + add;
    }
  }
  const bars = [...buckets.values()].sort((a, b) => a.label.localeCompare(b.label));
  return { series, bars };
}

const COMPARED: (TouchChannel | "email" | "walk_in")[] = ["cold_call", "instagram_dm", "facebook_dm", "warm_network", "referral", "inbound_post", "email", "walk_in"];

function channelRows(
  leads: readonly OutreachLead[],
  touches: readonly OutreachTouch[],
  tallies: readonly OutreachTally[],
  start: string | null,
  end: string,
): ChannelRow[] {
  return COMPARED.map((key) => {
    const scopedTouches = touches.filter((touch) => touch.channel === key && touch.direction !== "inbound" && inPeriod(touch.localDate, start, end));
    const scopedTallies = tallies.filter((tally) => tally.channel === key && inPeriod(tally.day, start, end));
    const bucket = sumActivity(scopedTouches, scopedTallies);
    const contacted = leads.filter((lead) => lead.outreachChannel === key && inPeriod(lead.firstContactedOn, start, end));
    const wins = leads.filter((lead) => lead.outreachChannel === key && lead.stage === "won" && inPeriod(lead.wonOn, start, end));
    const closed = closedCentsOf(wins);
    const meetings = leads.filter((lead) => lead.outreachChannel === key && inPeriod(lead.meetingBookedOn, start, end)).length;
    const proposals = leads.filter((lead) => lead.outreachChannel === key && inPeriod(lead.proposalOn, start, end)).length;
    const hidden = (key === "email" || key === "walk_in") && bucket.attempts === 0 && wins.length === 0 && meetings === 0 && proposals === 0;
    return {
      key,
      label: CHANNEL_LABEL[key],
      hidden,
      attempts: bucket.attempts,
      response: rate(bucket.responded, bucket.attempts),
      conversations: bucket.conversations,
      interested: bucket.positives,
      meetings,
      proposals,
      wins: wins.length,
      winRate: rate(wins.length, contacted.length),
      closedCents: closed.cents,
      minutes: bucket.minutes,
      perHourCents: perHourCents(closed.cents, bucket.minutes),
    };
  });
}

function hitSet(touches: readonly OutreachTouch[], tallies: readonly OutreachTally[]): { hits: Set<string>; first: string | null } {
  const byDay = new Map<string, { warm: number; calls: number; dms: number }>();
  const bump = (day: string, patch: Partial<{ warm: number; calls: number; dms: number }>) => {
    const row = byDay.get(day) ?? { warm: 0, calls: 0, dms: 0 };
    row.warm += patch.warm ?? 0;
    row.calls += patch.calls ?? 0;
    row.dms += patch.dms ?? 0;
    byDay.set(day, row);
  };
  for (const touch of touches) {
    if (touch.direction === "inbound") continue;
    if (touch.channel === "warm_network" || touch.channel === "referral") bump(touch.localDate, { warm: 1 });
    if (touch.channel === "cold_call") bump(touch.localDate, { calls: 1 });
    if (touch.channel === "instagram_dm" || touch.channel === "facebook_dm") bump(touch.localDate, { dms: 1 });
  }
  for (const tally of tallies) {
    if (tally.channel === "warm_network" || tally.channel === "referral") bump(tally.day, { warm: tally.attempts });
    if (tally.channel === "cold_call") bump(tally.day, { calls: tally.attempts });
    if (tally.channel === "instagram_dm" || tally.channel === "facebook_dm") bump(tally.day, { dms: tally.attempts });
  }
  const hits = new Set<string>();
  let first: string | null = null;
  for (const [day, counts] of byDay) {
    if (dayHit(counts)) hits.add(day);
    if (!first || day < first) first = day;
  }
  return { hits, first };
}

function periodLabel(start: string | null, end: string, range: OutreachRange): string {
  if (range === "all" || !start) return "All time";
  const short = (iso: string) => {
    const [y, m, d] = iso.split("-").map(Number);
    return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  };
  return `${short(start)}–${short(end)}`;
}

function countOn(leads: readonly OutreachLead[], start: string | null, end: string, pick: (lead: OutreachLead) => string | null): number {
  return leads.filter((lead) => inPeriod(pick(lead), start, end)).length;
}

/** Every figure on the Outreach page. Sub-tabs change the channel filter and nothing else. */
export function buildOutreach(facts: OutreachFacts): OutreachModel {
  const { today, tab, range, grain, cohort } = facts;
  const start = periodStart(today, range);
  const calendar = facts.calendar;
  const leads = facts.leads.filter((lead) => leadInTab(lead, tab));
  const touches = facts.touches.filter((touch) => touchInTab(touch.channel, tab));
  const tallies = facts.tallies.filter((tally) => tallyInTab(tally.channel, tab));
  const periodTouches = touches.filter((touch) => inPeriod(touch.localDate, start, today));
  const periodTallies = tallies.filter((tally) => inPeriod(tally.day, start, today));
  const bucket = sumActivity(periodTouches, periodTallies);
  const cohortLeads = leads.filter((lead) => {
    if (!lead.firstContactedOn) return false;
    if (cohort === "all") return true;
    return inPeriod(lead.firstContactedOn, start, today);
  });
  const funnel = funnelOf(cohortLeads);
  const wins = winsIn(leads, start, today);
  const closed = closedCentsOf(wins);
  const paidClientIds = new Set(wins.map((lead) => lead.clientId).filter((id): id is string => !!id));
  const paidCents = Math.round(
    facts.payments.filter((payment) => payment.status === "paid" && paidClientIds.has(payment.clientId)).reduce((sum, payment) => sum + payment.amount, 0) * 100,
  );
  const newMrrCents = wins.reduce((sum, lead) => sum + (lead.monthlyPlanCents ?? 0), 0);
  const daySpan: string[] = [];
  if (start) {
    for (let cursor = start; cursor <= today && daySpan.length < 120; cursor = addCalendarDays(cursor, 1)) daySpan.push(cursor);
  } else {
    for (const touch of periodTouches) if (!daySpan.includes(touch.localDate)) daySpan.push(touch.localDate);
    for (const tally of periodTallies) if (!daySpan.includes(tally.day)) daySpan.push(tally.day);
  }
  const hours = hoursFor(daySpan, periodTouches, periodTallies);
  const weekStart = addCalendarDays(sundayOf(today), -21);
  const rollingDays: string[] = [];
  for (let cursor = weekStart; cursor <= today; cursor = addCalendarDays(cursor, 1)) rollingDays.push(cursor);
  const rollingWins = winsIn(leads, weekStart, today);
  const rollingClosed = closedCentsOf(rollingWins);
  const rollingHours = hoursFor(rollingDays, touches.filter((touch) => inPeriod(touch.localDate, weekStart, today)), tallies.filter((tally) => inPeriod(tally.day, weekStart, today)));
  const days = wins
    .filter((lead) => lead.wonOn && lead.firstContactedOn && lead.wonOn >= lead.firstContactedOn)
    .map((lead) => calendarDaysBetween(lead.firstContactedOn as string, lead.wonOn as string));
  const followCounts = wins.map((lead) => facts.touches.filter((touch) => touch.leadId === lead.id && touch.isFollowUp && lead.wonOn && touch.localDate <= lead.wonOn).length);
  const periodExpenses = facts.expenses.filter((row) => inPeriod(row.expenseDate, start, today));
  const expenseCents = periodExpenses.length === 0 ? null : Math.round(periodExpenses.reduce((sum, row) => sum + row.amount, 0) * 100);
  const prospectsAdded = leads.filter((lead) => inPeriod(lead.createdOn, start, today)).length;
  const contacted = leads.filter((lead) => inPeriod(lead.firstContactedOn, start, today)).length;
  const channels = channelRows(leads, facts.touches.filter((touch) => touchInTab(touch.channel, tab)), facts.tallies.filter((tally) => tallyInTab(tally.channel, tab)), start, today);
  const revenueByChannel = channels
    .filter((row) => !row.hidden && (row.closedCents ?? 0) > 0)
    .map((row) => ({ key: row.key, label: row.label, cents: row.closedCents ?? 0, share: null as number | null }));
  const revenueSum = revenueByChannel.reduce((sum, row) => sum + row.cents, 0);
  for (const row of revenueByChannel) row.share = revenueSum === 0 ? null : Math.round((row.cents / revenueSum) * 100);

  const weekTouches = facts.touches.filter((touch) => inPeriod(touch.localDate, sundayOf(today), today));
  const weekTallies = facts.tallies.filter((tally) => inPeriod(tally.day, sundayOf(today), today));
  const week = sumActivity(weekTouches, weekTallies);
  const weekProposals = facts.leads.filter((lead) => inPeriod(lead.proposalOn, sundayOf(today), today)).length;
  const weekClients = facts.leads.filter((lead) => lead.stage === "won" && inPeriod(lead.wonOn, sundayOf(today), today)).length;
  const actuals: Record<string, number> = {
    calls: week.calls,
    coldDms: week.igDms + week.fbDms,
    warm: week.warmMessages,
    referralAsks: week.referralAsks,
    fbPosts: week.fbPosts,
    igPosts: week.igPosts,
    researched: week.prospectsResearched,
    conversations: week.conversations,
    proposals: weekProposals,
    clients: weekClients,
  };
  const targets = {
    pace: weekPace(today, calendar),
    rows: WEEKLY_TARGET_DEFS.map((def): TargetRow => ({ ...def, actual: actuals[def.key] ?? 0 })),
  };

  const todayBucket = sumActivity(
    facts.touches.filter((touch) => touch.localDate === today),
    facts.tallies.filter((tally) => tally.day === today),
  );
  const streakSource = hitSet(facts.touches, facts.tallies);
  const followUps = followUpsDue(facts.leads, facts.touches, today, calendar);
  const chartGrain: OutreachGrain = grain;
  const charts = barsFor(tab, chartGrain, start, today, touches, tallies);

  return {
    today,
    timeZone: facts.timeZone,
    generatedAt: facts.generatedAt,
    tab,
    range,
    grain: chartGrain,
    cohort,
    periodLabel: periodLabel(start, today, range),
    truncated: facts.truncated,
    prospectsContacted: contacted,
    prospectsAdded,
    prospectsResearched: bucket.prospectsResearched,
    activity: {
      calls: bucket.calls,
      igDms: bucket.igDms,
      fbDms: bucket.fbDms,
      warm: bucket.warmMessages,
      referralAsks: bucket.referralAsks,
      followUps: bucket.followUpTouches + periodTallies.reduce((sum, tally) => sum + (tally.channel === BLOCK_CHANNEL || (POST_CHANNELS as readonly string[]).includes(tally.channel) ? 0 : tally.followUps), 0),
      posts: bucket.posts,
      fbPosts: bucket.fbPosts,
      igPosts: bucket.igPosts,
      touchpoints: bucket.touchpoints,
      series: charts.series,
      bars: charts.bars,
    },
    rates: {
      contact: rate(bucket.reached, bucket.attempts),
      response: rate(bucket.responded, bucket.attempts),
      conversation: rate(bucket.conversations, bucket.attempts),
      positive: rate(bucket.positives, bucket.responded),
      followUpResponse: rate(bucket.followUpResponded, bucket.followUpTouches),
    },
    counts: {
      conversations: bucket.conversations,
      interestedLeads: countOn(leads, start, today, (lead) => lead.interestedOn),
      meetingsBooked: countOn(leads, start, today, (lead) => lead.meetingBookedOn),
      meetingsHeld: countOn(leads, start, today, (lead) => lead.meetingHeldOn),
      proposals: countOn(leads, start, today, (lead) => lead.proposalOn),
      wins: wins.length,
    },
    funnel,
    revenue: {
      closedCents: closed.cents,
      unvaluedWins: closed.unvalued,
      wins: wins.length,
      averageCents: closed.cents === null || wins.length - closed.unvalued === 0 ? null : Math.round(closed.cents / (wins.length - closed.unvalued)),
      paidCents,
      newMrrCents,
      perProspectCents: contacted === 0 || closed.cents === null ? null : Math.round(closed.cents / contacted),
      byChannel: revenueByChannel,
    },
    efficiency: {
      daysMedian: median(days),
      daysMean: mean(days) === null ? null : Math.round((mean(days) as number) * 10) / 10,
      followUpsMedian: wins.length === 0 ? null : median(followCounts),
      perHourCents: perHourCents(closed.cents, hours.minutes),
      rollingPerHourCents: perHourCents(rollingClosed.cents, rollingHours.minutes),
      hoursEstimated: hours.estimated,
      needsHours: hours.minutes <= 0,
      perChannelHour: channels.filter((row) => !row.hidden).map((row) => ({ label: row.label, cents: row.perHourCents })),
      costPerLeadCents: expenseCents === null || prospectsAdded === 0 ? null : Math.round(expenseCents / prospectsAdded),
      costPerAcquisitionCents: expenseCents === null || wins.length === 0 ? null : Math.round(expenseCents / wins.length),
    },
    channels,
    targets,
    todayStrip: {
      calls: todayBucket.calls,
      igDms: todayBucket.igDms,
      fbDms: todayBucket.fbDms,
      warm: todayBucket.warmMessages,
      referralAsks: todayBucket.referralAsks,
      posts: todayBucket.posts,
      minimumHit: dayHit({ warm: todayBucket.warmMessages, calls: todayBucket.calls, dms: todayBucket.igDms + todayBucket.fbDms }),
    },
    streak: {
      current: currentStreak(streakSource.hits, today),
      best: bestStreak(streakSource.hits, today, streakSource.first),
      dots: streakDots(streakSource.hits, today),
    },
    followUps: {
      overdue: followUps.filter((row) => row.bucket === "overdue").length,
      today: followUps.filter((row) => row.bucket === "today").length,
      upcoming: followUps.filter((row) => row.bucket === "upcoming").length,
      rows: followUps,
    },
    goal: {
      goalCents: MONTHLY_GOAL_CENTS,
      mrrCents: facts.careMrrCents,
      percent: facts.careMrrCents === null ? null : Math.round((facts.careMrrCents / MONTHLY_GOAL_CENTS) * 100),
      remainingCents: facts.careMrrCents === null ? null : Math.max(0, MONTHLY_GOAL_CENTS - facts.careMrrCents),
      plannedMrrCents: newMrrCents,
    },
  };
}

export function kindForChannel(channel: TouchChannel): "call" | "dm" | "message" | "email" | "meeting" {
  if (channel === "cold_call") return "call";
  if (channel === "instagram_dm" || channel === "facebook_dm") return "dm";
  if (channel === "email") return "email";
  if (channel === "walk_in") return "meeting";
  return "message";
}

/** Milestone timestamps a touch may set. Earliest wins; the caller compares. */
export function milestonesFor(outcome: Outcome | null): {
  decisionMaker: boolean;
  conversation: boolean;
  interested: boolean;
  meetingBooked: boolean;
} {
  const flags = outcomeFlags(outcome);
  return {
    decisionMaker: flags.reachedDm,
    conversation: flags.conversation,
    interested: outcome === "interested" || outcome === "meeting_booked",
    meetingBooked: outcome === "meeting_booked",
  };
}

export function parseTab(value: string | undefined): OutreachTab {
  return value === "cold" || value === "warm" || value === "marketing" || value === "pipeline" ? value : "overview";
}

export function parseRange(value: string | undefined): OutreachRange {
  return value === "7d" || value === "12w" || value === "all" ? value : "4w";
}

export function parseGrain(value: string | undefined, range: OutreachRange): OutreachGrain {
  if (value === "day" || value === "week") return value;
  return range === "7d" ? "day" : "week";
}

export function parseCohort(value: string | undefined): OutreachCohort {
  return value === "all" ? "all" : "period";
}
