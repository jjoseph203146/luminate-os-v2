// Outreach logging and the owner dashboard. Pages call this, never the database.
import { assertCan } from "@/platform/auth/permissions";
import type { Actor } from "@/platform/auth/types";
import { parseInput } from "@/platform/auth/schemas";
import { toLocalDate } from "@/platform/calendar/business-days";
import { createAdminClient, readDb } from "@/platform/db/server";
import { writeAudit } from "@/platform/audit/audit";
import { stampActor } from "@/platform/audit/stamp";
import { PermissionError, RateLimitError, RuleError } from "@/platform/errors";
import { createRateLimiter } from "@/platform/security/rate-limit";
import { getCalendar } from "@/domains/admin/service";
import * as calendarRepo from "@/domains/admin/repo";
import { createLead } from "@/domains/growth/service";
import { getMoneyOverview } from "@/domains/money/service";
import {
  activityCreateSchema,
  doNotContactSchema,
  leadSearchSchema,
  quickLeadSchema,
  tallyAddSchema,
  tallyAdjustSchema,
  voidActivitySchema,
} from "./schemas";
import type { CalendarConfig } from "@/platform/calendar/business-days";
import { buildOutreach, kindForChannel, milestonesFor, nextCadenceDate, outcomeFlags, parseCohort, parseGrain, parseRange, parseTab } from "./rules";
import * as repo from "./repo";
import { OutreachNotReadyError } from "./repo";
import type { OutreachModel, OutreachTab, Outcome, TouchChannel } from "./types";

type Writer = Extract<Actor, { type: "owner" | "bot" }>;

const ownerLimiter = createRateLimiter({ max: 60, windowMs: 60_000 });
const botLimiter = createRateLimiter({ max: 120, windowMs: 60_000 });
const NOT_FOUND = "That lead could not be found. It may have been deleted.";
const NO_MATCH = "No lead matches that business name. Nothing was created.";
const MANY_MATCH = "More than one lead has that business name. Send the lead id.";

function assertWriter(actor: Actor): asserts actor is Writer {
  assertCan(actor, "outreach.write");
  if (actor.type !== "owner" && actor.type !== "bot") throw new PermissionError();
}

function checkRate(actor: Writer, now: Date): void {
  const limiter = actor.type === "bot" ? botLimiter : ownerLimiter;
  const key = actor.type === "owner" ? actor.userId : actor.name;
  if (!limiter.check(key, now.getTime())) throw new RateLimitError("Too many changes at once. Wait a minute and try again.");
}

async function dbFor(actor: Writer) {
  return actor.type === "owner" ? readDb(actor) : createAdminClient();
}

function who(actor: Writer): { actorType: string; actorName: string | null } {
  if (actor.type === "bot") return { actorType: "bot", actorName: actor.name };
  return { actorType: "owner", actorName: null };
}

function readyOrThrow(error: unknown): never {
  if (error instanceof OutreachNotReadyError) throw new RuleError(error.message);
  throw error;
}

function earlier(current: string | null, next: string): string {
  return !current || next < current ? next : current;
}

export async function getOutreach(actor: Actor, query: { tab?: string; range?: string; grain?: string; cohort?: string }, now: Date = new Date()): Promise<OutreachModel> {
  assertCan(actor, "dashboard.read");
  assertCan(actor, "growth.read");
  const calendar = await getCalendar(actor);
  const today = toLocalDate(now, calendar.timeZone);
  const range = parseRange(query.range);
  const tab: OutreachTab = parseTab(query.tab);
  const db = await readDb(actor);
  const [leadLoad, touchLoad, tallyLoad, payments, expenses] = await Promise.all([
    repo.listOutreachLeads(db),
    repo.listOutreachTouches(db),
    repo.listTallies(db),
    repo.listPaidPayments(db),
    repo.listMarketingExpenses(db),
  ]);
  const local = (iso: string) => toLocalDate(new Date(iso), calendar.timeZone);
  let careMrrCents: number | null = null;
  try {
    const money = await getMoneyOverview(actor, { now: () => now });
    careMrrCents = money.mrr?.cents ?? null;
  } catch (error) {
    if (!(error instanceof PermissionError)) console.warn("outreach: care MRR unavailable");
  }
  return buildOutreach({
    today,
    timeZone: calendar.timeZone,
    generatedAt: now.toISOString(),
    tab,
    range,
    grain: parseGrain(query.grain, range),
    cohort: parseCohort(query.cohort),
    truncated: leadLoad.truncated || touchLoad.truncated || tallyLoad.truncated,
    careMrrCents,
    leads: leadLoad.rows.map((row) => repo.toOutreachLead(row, local)),
    touches: touchLoad.rows.map((row) => ({ ...row, localDate: local(row.occurredAt) })),
    tallies: tallyLoad.rows,
    payments,
    expenses,
    calendar: { timeZone: calendar.timeZone, workingDays: calendar.workingDays, holidays: new Set(calendar.holidays.map((holiday) => holiday.date)) },
  });
}

export async function outreachLeadLabel(actor: Actor, id: string): Promise<string | null> {
  assertCan(actor, "growth.read");
  try {
    const row = await repo.readOutreachLead(await readDb(actor), id);
    return row?.business_name ?? null;
  } catch (error) {
    readyOrThrow(error);
  }
}

export async function searchOutreachLeads(actor: Actor, raw: unknown): Promise<{ id: string; businessName: string }[]> {
  assertCan(actor, "outreach.write");
  const { q } = parseInput(leadSearchSchema, raw);
  return repo.searchBusinesses(await readDb(actor), q);
}

async function resolveLead(db: Awaited<ReturnType<typeof dbFor>>, input: { leadId?: string | null; businessName?: string | null }): Promise<string> {
  if (input.leadId) {
    const row = await repo.readOutreachLead(db, input.leadId);
    if (!row) throw new RuleError(NOT_FOUND);
    return input.leadId;
  }
  const name = input.businessName?.trim();
  if (!name) throw new RuleError(NO_MATCH);
  const matches = await repo.findLeadsByBusiness(db, name);
  if (matches.length === 0) throw new RuleError(NO_MATCH);
  if (matches.length > 1) throw new RuleError(MANY_MATCH);
  return matches[0]!.id;
}

/** Appends one touch and moves milestone timestamps forward only when this touch is earlier. */
export async function createOutreachActivity(actor: Actor, raw: unknown, now: Date = new Date()): Promise<{ id: string; leadId: string }> {
  assertWriter(actor);
  const input = parseInput(activityCreateSchema, raw);
  checkRate(actor, now);
  const db = await dbFor(actor);
  let leadId: string;
  try {
    leadId = await resolveLead(db, input);
  } catch (error) {
    readyOrThrow(error);
  }
  const occurredAt = input.occurredAt ?? now.toISOString();
  const channel = input.channel;
  const kind = input.kind ?? kindForChannel(channel);
  const actorStamp = who(actor);
  const calendar = await businessCalendar(db);
  const prior = await repo.touchesForLead(db, leadId);
  const priorFollowUps = prior.filter((row) => !row.voidedAt && row.isFollowUp).length;
  let id: string;
  try {
    id = await repo.insertTouch(db, {
      leadId,
      channel,
      outcome: input.outcome,
      kind,
      direction: "outbound",
      occurredAt,
      durationMinutes: input.durationMinutes,
      isFollowUp: input.isFollowUp === true,
      isReferralAsk: input.isReferralAsk === true || channel === "referral",
      summary: input.summary,
      actorType: actorStamp.actorType,
      actorName: actorStamp.actorName,
    });
  } catch (error) {
    readyOrThrow(error);
  }
  try {
    await applyTouchMilestones(db, leadId, calendar, { occurredAt, channel, outcome: input.outcome, isFollowUp: input.isFollowUp === true, priorFollowUps });
  } catch (error) {
    readyOrThrow(error);
  }
  await writeAudit(actor, {
    action: "outreach.activity_created",
    entityType: "lead_activity",
    entityId: id,
    after: stampActor(actor, { leadId, channel, outcome: input.outcome, kind }),
  });
  return { id, leadId };
}

async function businessCalendar(db: Awaited<ReturnType<typeof dbFor>>): Promise<CalendarConfig> {
  const calendar = await calendarRepo.getCalendar(db);
  return {
    timeZone: calendar.timeZone,
    workingDays: calendar.workingDays,
    holidays: new Set(calendar.holidays.map((holiday) => holiday.date)),
  };
}

function putEarlier(patch: repo.OutreachColumnPatch, key: "firstContactedAt" | "conversationAt" | "interestedAt" | "meetingBookedAt", current: string | null, next: string): void {
  const value = earlier(current, next);
  if (value !== current) patch[key] = value;
}

async function applyTouchMilestones(
  db: Awaited<ReturnType<typeof dbFor>>,
  leadId: string,
  calendar: CalendarConfig,
  touch: { occurredAt: string; channel: TouchChannel; outcome: Outcome; isFollowUp: boolean; priorFollowUps: number },
): Promise<void> {
  const lead = await repo.readOutreachLead(db, leadId);
  if (!lead) throw new RuleError(NOT_FOUND);
  const flags = milestonesFor(touch.outcome);
  const patch: repo.OutreachColumnPatch = {};
  if (!lead.outreach_channel) patch.outreachChannel = touch.channel;
  putEarlier(patch, "firstContactedAt", lead.first_contacted_at, touch.occurredAt);
  if (flags.decisionMaker && lead.decision_maker_reached !== true) patch.decisionMakerReached = true;
  if (flags.conversation) putEarlier(patch, "conversationAt", lead.conversation_at, touch.occurredAt);
  if (flags.interested) putEarlier(patch, "interestedAt", lead.interested_at, touch.occurredAt);
  if (flags.meetingBooked) putEarlier(patch, "meetingBookedAt", lead.meeting_booked_at, touch.occurredAt);
  if (!outcomeFlags(touch.outcome).responded && !lead.follow_up_date) {
    const step = touch.isFollowUp ? touch.priorFollowUps + 1 : touch.priorFollowUps;
    patch.followUpDate = nextCadenceDate(toLocalDate(new Date(touch.occurredAt), calendar.timeZone), step, calendar);
  }
  if (Object.keys(patch).length === 0) return;
  const saved = await repo.patchOutreachColumns(db, leadId, patch);
  if (!saved) throw new RuleError(NOT_FOUND);
}

/** Adds to a day and channel. It never replaces the numbers already stored. */
export async function addOutreachTally(actor: Actor, raw: unknown, now: Date = new Date()): Promise<{ id: string }> {
  assertWriter(actor);
  const input = parseInput(actor.type === "owner" ? tallyAdjustSchema : tallyAddSchema, raw);
  checkRate(actor, now);
  const db = await dbFor(actor);
  const actorStamp = who(actor);
  let id: string;
  try {
    id = await repo.addTally(db, {
      day: input.day,
      channel: input.channel,
      attempts: input.attempts ?? 0,
      responses: input.responses ?? 0,
      conversations: input.conversations ?? 0,
      positives: input.positives ?? 0,
      followUps: input.followUps ?? 0,
      referralAsks: input.referralAsks ?? 0,
      posts: input.posts ?? 0,
      prospectsResearched: input.prospectsResearched ?? 0,
      minutes: input.minutes ?? 0,
      actorType: actorStamp.actorType,
      actorName: actorStamp.actorName,
    });
  } catch (error) {
    readyOrThrow(error);
  }
  await writeAudit(actor, {
    action: "outreach.tally_added",
    entityType: "outreach_tally",
    entityId: id,
    after: stampActor(actor, { day: input.day, channel: input.channel }),
  });
  return { id };
}

/** Soft-void. The row stays. Only the owner can undo a mis-tap. */
export async function voidOutreachActivity(actor: Actor, raw: unknown, now: Date = new Date()): Promise<{ id: string }> {
  assertWriter(actor);
  if (actor.type !== "owner") throw new RuleError("Only the owner can undo a logged touch.");
  const { id } = parseInput(voidActivitySchema, raw);
  checkRate(actor, now);
  const db = await dbFor(actor);
  let touch: Awaited<ReturnType<typeof repo.readTouch>>;
  let voided = false;
  try {
    touch = await repo.readTouch(db, id);
    voided = touch && !touch.voidedAt ? await repo.voidTouch(db, id, now.toISOString()) : false;
    if (voided && touch) await recomputeAfterVoid(db, touch.leadId, touch.occurredAt, touch.outcome);
  } catch (error) {
    readyOrThrow(error);
  }
  if (!voided) throw new RuleError("That touch was not found, or it was already undone.");
  await writeAudit(actor, { action: "outreach.activity_voided", entityType: "lead_activity", entityId: id, after: { voided: true } });
  return { id };
}

async function recomputeAfterVoid(db: Awaited<ReturnType<typeof dbFor>>, leadId: string, voidedAt: string, voidedOutcome: string | null): Promise<void> {
  const lead = await repo.readOutreachLead(db, leadId);
  if (!lead) return;
  const live = (await repo.touchesForLead(db, leadId)).filter((row) => !row.voidedAt && row.kind !== "stage" && row.kind !== "note" && row.direction !== "inbound" && row.channel);
  const times = live.map((row) => row.occurredAt).sort();
  const earliest = times[0] ?? null;
  const latest = times[times.length - 1] ?? null;
  const earliestWhere = (pred: (outcome: string | null) => boolean) => live.filter((row) => pred(row.outcome)).map((row) => row.occurredAt).sort()[0] ?? null;
  const keepOrClear = (current: string | null, next: string | null): string | null | undefined => {
    if (next) return current && current < next ? undefined : next;
    return current === voidedAt ? null : undefined;
  };
  const patch: repo.OutreachColumnPatch = { lastTouchAt: latest };
  const first = keepOrClear(lead.first_contacted_at, earliest);
  if (first !== undefined) patch.firstContactedAt = first;
  const conversation = keepOrClear(lead.conversation_at, earliestWhere((outcome) => milestonesFor(outcome as Outcome | null).conversation));
  if (conversation !== undefined) patch.conversationAt = conversation;
  const interested = keepOrClear(lead.interested_at, earliestWhere((outcome) => milestonesFor(outcome as Outcome | null).interested));
  if (interested !== undefined) patch.interestedAt = interested;
  const meeting = keepOrClear(lead.meeting_booked_at, earliestWhere((outcome) => milestonesFor(outcome as Outcome | null).meetingBooked));
  if (meeting !== undefined) patch.meetingBookedAt = meeting;
  if (outcomeFlags(voidedOutcome).reachedDm && !live.some((row) => outcomeFlags(row.outcome).reachedDm) && lead.decision_maker_reached) {
    patch.decisionMakerReached = false;
  }
  await repo.patchOutreachColumns(db, leadId, patch);
}

export async function createOutreachLead(actor: Actor, raw: unknown, now: Date = new Date()): Promise<{ id: string; duplicate: boolean }> {
  assertWriter(actor);
  assertCan(actor, "leads.write");
  const input = parseInput(quickLeadSchema, raw);
  const saved = await createLead(actor, { name: input.businessName, businessName: input.businessName, source: null }, now);
  const db = await dbFor(actor);
  try {
    await repo.patchOutreachColumns(db, saved.id, {
      outreachChannel: input.channel,
      kind: input.channel === "inbound_post" ? "inbound" : "outbound",
    });
  } catch (error) {
    readyOrThrow(error);
  }
  return saved;
}

export async function setDoNotContact(actor: Actor, raw: unknown, now: Date = new Date()): Promise<{ id: string }> {
  assertWriter(actor);
  const input = parseInput(doNotContactSchema, raw);
  checkRate(actor, now);
  const db = await dbFor(actor);
  let saved = false;
  try {
    saved = await repo.patchOutreachColumns(db, input.id, { doNotContact: input.doNotContact });
  } catch (error) {
    readyOrThrow(error);
  }
  if (!saved) throw new RuleError(NOT_FOUND);
  await writeAudit(actor, {
    action: "outreach.do_not_contact",
    entityType: "lead",
    entityId: input.id,
    after: stampActor(actor, { doNotContact: input.doNotContact }),
  });
  return { id: input.id };
}

/** Fields a lead update may set. wonAt is refused for a bot. */
export async function applyOutreachLeadPatch(actor: Actor, leadId: string, patch: repo.OutreachColumnPatch): Promise<string[]> {
  assertWriter(actor);
  if (actor.type === "bot" && patch.wonAt !== undefined) throw new RuleError("A bot cannot set won_at. The owner marks Won in the app.");
  const changed = Object.entries(patch).filter(([, value]) => value !== undefined).map(([key]) => key);
  if (changed.length === 0) return [];
  const db = await dbFor(actor);
  try {
    if (!(await repo.patchOutreachColumns(db, leadId, patch))) throw new RuleError(NOT_FOUND);
  } catch (error) {
    readyOrThrow(error);
  }
  return changed;
}
