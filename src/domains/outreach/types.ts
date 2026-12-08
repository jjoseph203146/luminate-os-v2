// Outreach dashboard types. The page never selects email, phone, or notes.
import type { Stage } from "@/domains/growth/types";

/** Channels a lead or a touch can have. Email and walk-in are allowed and hidden when unused. */
export const TOUCH_CHANNELS = ["cold_call", "instagram_dm", "facebook_dm", "warm_network", "referral", "inbound_post", "email", "walk_in"] as const;
export type TouchChannel = (typeof TOUCH_CHANNELS)[number];

export const POST_CHANNELS = ["facebook_post", "instagram_post"] as const;
export type PostChannel = (typeof POST_CHANNELS)[number];

/** Day's total outreach minutes. Not a lead channel. */
export const BLOCK_CHANNEL = "block";

export const TALLY_CHANNELS = [...TOUCH_CHANNELS, ...POST_CHANNELS, BLOCK_CHANNEL] as const;
export type TallyChannel = (typeof TALLY_CHANNELS)[number];

export const COLD_CHANNELS = ["cold_call", "instagram_dm", "facebook_dm", "email", "walk_in"] as const satisfies readonly TouchChannel[];
export const WARM_CHANNELS = ["warm_network", "referral"] as const satisfies readonly TouchChannel[];

/** One outcome per touch: the furthest step reached. */
export const OUTCOMES = ["no_answer", "no_reply", "voicemail", "gatekeeper", "reached", "replied", "conversation", "not_interested", "interested", "meeting_booked"] as const;
export type Outcome = (typeof OUTCOMES)[number];

export const ACTIVITY_KINDS = ["call", "dm", "message", "email", "meeting"] as const;
export type OutreachActivityKind = (typeof ACTIVITY_KINDS)[number];

export const TABS = ["overview", "cold", "warm", "marketing", "pipeline"] as const;
export type OutreachTab = (typeof TABS)[number];

export const RANGES = ["7d", "4w", "12w", "all"] as const;
export type OutreachRange = (typeof RANGES)[number];

export const GRAINS = ["day", "week"] as const;
export type OutreachGrain = (typeof GRAINS)[number];

export const COHORTS = ["period", "all"] as const;
export type OutreachCohort = (typeof COHORTS)[number];

export const CHANNEL_LABEL: Record<TouchChannel | PostChannel, string> = {
  cold_call: "Cold Call",
  instagram_dm: "Instagram DM",
  facebook_dm: "Facebook DM",
  warm_network: "Warm Network",
  referral: "Referral",
  inbound_post: "Inbound/Post",
  email: "Email",
  walk_in: "Walk-in",
  facebook_post: "Facebook post",
  instagram_post: "Instagram post",
};

export const OUTCOME_LABEL: Record<Outcome, string> = {
  no_answer: "No answer",
  no_reply: "No reply",
  voicemail: "Voicemail",
  gatekeeper: "Gatekeeper",
  reached: "Reached owner",
  replied: "Replied",
  conversation: "Conversation",
  not_interested: "Not interested",
  interested: "Interested",
  meeting_booked: "Meeting booked",
};

/** Chart-only tokens. UI chrome does not use these. */
export const CHANNEL_CHART: Record<TouchChannel | PostChannel, string> = {
  cold_call: "var(--chart-1)",
  instagram_dm: "var(--chart-2)",
  facebook_dm: "var(--chart-3)",
  warm_network: "var(--chart-4)",
  referral: "var(--chart-5)",
  inbound_post: "var(--chart-6)",
  email: "var(--chart-neutral)",
  walk_in: "var(--chart-neutral)",
  facebook_post: "var(--chart-3)",
  instagram_post: "var(--chart-2)",
};

export interface OutcomeFlags {
  responded: boolean;
  reachedDm: boolean;
  conversation: boolean;
  positive: boolean;
}

export interface Rate {
  /** Whole percent. Null when the denominator is 0 — never 0% for an empty sample. */
  percent: number | null;
  numerator: number;
  denominator: number;
  /** True when the denominator is at least 1 and under 20. */
  smallSample: boolean;
}

export interface OutreachLead {
  id: string;
  businessName: string;
  stage: Stage;
  kind: "inbound" | "outbound" | null;
  doNotContact: boolean;
  outreachChannel: TouchChannel | null;
  createdOn: string;
  firstContactedOn: string | null;
  conversationOn: string | null;
  interestedOn: string | null;
  meetingBookedOn: string | null;
  meetingHeldOn: string | null;
  proposalOn: string | null;
  wonOn: string | null;
  /** Dollars. Null when the win has no contracted amount. Not revenue. */
  closedAmount: number | null;
  monthlyPlanCents: number | null;
  clientId: string | null;
  followUpDate: string | null;
  nextStepOn: string | null;
  lastTouchOn: string | null;
}

export interface OutreachTouch {
  id: string;
  leadId: string;
  channel: TouchChannel;
  outcome: Outcome | null;
  localDate: string;
  occurredAt: string;
  durationMinutes: number | null;
  isFollowUp: boolean;
  isReferralAsk: boolean;
  direction: "inbound" | "outbound" | null;
}

export interface OutreachTally {
  day: string;
  channel: string;
  attempts: number;
  responses: number;
  conversations: number;
  positives: number;
  followUps: number;
  referralAsks: number;
  posts: number;
  prospectsResearched: number;
  minutes: number;
}

export interface OutreachPayment {
  clientId: string;
  /** Dollars, as stored on revenue_events. */
  amount: number;
  status: string;
}

export interface OutreachExpense {
  amount: number;
  expenseDate: string;
}

export interface OutreachFacts {
  today: string;
  timeZone: string;
  generatedAt: string;
  tab: OutreachTab;
  range: OutreachRange;
  grain: OutreachGrain;
  cohort: OutreachCohort;
  truncated: boolean;
  /** Null when Stripe MRR could not be read. Zero is a real empty book. */
  careMrrCents: number | null;
  leads: OutreachLead[];
  touches: OutreachTouch[];
  tallies: OutreachTally[];
  payments: OutreachPayment[];
  /** Marketing expenses in the selected period. Empty means not tracked. */
  expenses: OutreachExpense[];
  calendar: { timeZone: string; workingDays: readonly number[]; holidays: ReadonlySet<string> };
}

export interface FollowUpRow {
  id: string;
  businessName: string;
  channelLabel: string;
  lastOutcomeLabel: string;
  daysSinceTouch: number | null;
  dueOn: string;
  bucket: "overdue" | "today" | "upcoming";
  href: string;
}

export interface ChartSeries {
  key: string;
  label: string;
  token: string;
}

export interface ChartRow {
  label: string;
  values: Record<string, number>;
}

export interface FunnelStep {
  key: string;
  label: string;
  count: number;
  ofPrevious: number | null;
  ofContacted: number | null;
}

export interface ChannelRow {
  key: string;
  label: string;
  hidden: boolean;
  attempts: number;
  response: Rate;
  conversations: number;
  interested: number;
  meetings: number;
  proposals: number;
  wins: number;
  winRate: Rate;
  closedCents: number | null;
  minutes: number;
  perHourCents: number | null;
}

export interface TargetRow {
  key: string;
  label: string;
  note: string;
  actual: number;
  min: number;
  max: number;
  tabs: readonly OutreachTab[];
}

export interface OutreachModel {
  today: string;
  timeZone: string;
  generatedAt: string;
  tab: OutreachTab;
  range: OutreachRange;
  grain: OutreachGrain;
  cohort: OutreachCohort;
  periodLabel: string;
  truncated: boolean;
  prospectsContacted: number;
  prospectsAdded: number;
  prospectsResearched: number;
  activity: {
    calls: number;
    igDms: number;
    fbDms: number;
    warm: number;
    referralAsks: number;
    followUps: number;
    posts: number;
    fbPosts: number;
    igPosts: number;
    touchpoints: number;
    series: ChartSeries[];
    bars: ChartRow[];
  };
  rates: {
    contact: Rate;
    response: Rate;
    conversation: Rate;
    positive: Rate;
    followUpResponse: Rate;
  };
  counts: {
    conversations: number;
    interestedLeads: number;
    meetingsBooked: number;
    meetingsHeld: number;
    proposals: number;
    wins: number;
  };
  funnel: {
    steps: FunnelStep[];
    closeRate: Rate;
    prospectToClient: Rate;
  };
  revenue: {
    /** Cents. Null when no win in the period has a contracted amount. */
    closedCents: number | null;
    unvaluedWins: number;
    wins: number;
    averageCents: number | null;
    /** Cents of paid revenue_events for the linked clients. Null is not used: 0 means none paid. */
    paidCents: number;
    newMrrCents: number;
    perProspectCents: number | null;
    byChannel: { key: string; label: string; cents: number; share: number | null }[];
  };
  efficiency: {
    daysMedian: number | null;
    daysMean: number | null;
    followUpsMedian: number | null;
    perHourCents: number | null;
    rollingPerHourCents: number | null;
    hoursEstimated: boolean;
    needsHours: boolean;
    perChannelHour: { label: string; cents: number | null }[];
    /** Null when no marketing expense rows exist in the period. */
    costPerLeadCents: number | null;
    costPerAcquisitionCents: number | null;
  };
  channels: ChannelRow[];
  targets: { pace: number; rows: TargetRow[] };
  todayStrip: {
    calls: number;
    igDms: number;
    fbDms: number;
    warm: number;
    referralAsks: number;
    posts: number;
    minimumHit: boolean;
  };
  streak: { current: number; best: number; dots: { date: string; state: "hit" | "miss" | "off" | "pending" }[] };
  followUps: { overdue: number; today: number; upcoming: number; rows: FollowUpRow[] };
  goal: {
    goalCents: number;
    mrrCents: number | null;
    percent: number | null;
    remainingCents: number | null;
    plannedMrrCents: number;
  };
}
