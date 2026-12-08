// Database access for outreach. Called only from the outreach service, and from the
// growth service when a Won save or a lead update stamps milestone columns.
// The page selects no email, phone, notes, or touch summary.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/types/database";
import { isUndefinedColumn } from "@/platform/db/schema-errors";
import { stageOf } from "@/domains/growth/rules";
import type { Stage } from "@/domains/growth/types";
import { isTouchChannel } from "./rules";
import type { Outcome, OutreachLead, OutreachTally, OutreachTouch, TouchChannel } from "./types";

type Db = SupabaseClient<Database>;

const LEAD_LIMIT = 2000;
const TOUCH_LIMIT = 8000;
const TALLY_LIMIT = 4000;
const PAYMENT_LIMIT = 5000;

const LEAD_COLUMNS = "id,business_name,status,kind,do_not_contact,decision_maker_reached,outreach_channel,created_at,first_contacted_at,conversation_at,interested_at,meeting_booked_at,meeting_held_at,proposal_sent_at,won_at,closed_amount,monthly_plan_cents,client_id,follow_up_date,next_step_on,last_touch_at";

const TOUCH_COLUMNS = "id,lead_id,channel,outcome,occurred_at,duration_minutes,is_follow_up,is_referral_ask,direction,kind,voided_at";

export class OutreachNotReadyError extends Error {
  constructor() {
    super("Apply migration 0012 before saving this.");
    this.name = "OutreachNotReadyError";
  }
}

function asStage(status: string): Stage {
  return stageOf(status);
}

function dayOf(value: string | null): string | null {
  if (!value) return null;
  return value.slice(0, 10);
}

type LeadRow = {
  id: string;
  business_name: string;
  status: string;
  kind: string | null;
  do_not_contact: boolean;
  decision_maker_reached: boolean | null;
  outreach_channel: string | null;
  created_at: string;
  first_contacted_at: string | null;
  conversation_at: string | null;
  interested_at: string | null;
  meeting_booked_at: string | null;
  meeting_held_at: string | null;
  proposal_sent_at: string | null;
  won_at: string | null;
  closed_amount: number | null;
  monthly_plan_cents: number | null;
  client_id: string | null;
  follow_up_date: string | null;
  next_step_on: string | null;
  last_touch_at: string | null;
};

export function toOutreachLead(row: LeadRow, local: (iso: string) => string): OutreachLead {
  return {
    id: row.id,
    businessName: row.business_name,
    stage: asStage(row.status),
    kind: row.kind === "inbound" || row.kind === "outbound" ? row.kind : null,
    doNotContact: row.do_not_contact,
    outreachChannel: isTouchChannel(row.outreach_channel) ? row.outreach_channel : null,
    createdOn: local(row.created_at),
    firstContactedOn: row.first_contacted_at ? local(row.first_contacted_at) : null,
    conversationOn: row.conversation_at ? local(row.conversation_at) : null,
    interestedOn: row.interested_at ? local(row.interested_at) : null,
    meetingBookedOn: row.meeting_booked_at ? local(row.meeting_booked_at) : null,
    meetingHeldOn: row.meeting_held_at ? local(row.meeting_held_at) : null,
    proposalOn: row.proposal_sent_at ? local(row.proposal_sent_at) : null,
    wonOn: row.won_at ? local(row.won_at) : null,
    closedAmount: row.closed_amount === null ? null : Number(row.closed_amount),
    monthlyPlanCents: row.monthly_plan_cents,
    clientId: row.client_id,
    followUpDate: row.follow_up_date,
    nextStepOn: row.next_step_on,
    lastTouchOn: row.last_touch_at ? local(row.last_touch_at) : null,
  };
}

export async function listOutreachLeads(db: Db): Promise<{ rows: LeadRow[]; truncated: boolean }> {
  const { data, error } = await db.from("leads").select(LEAD_COLUMNS).order("created_at", { ascending: false }).limit(LEAD_LIMIT);
  if (error) throw new Error("Could not read leads for outreach");
  return { rows: (data ?? []) as LeadRow[], truncated: (data?.length ?? 0) >= LEAD_LIMIT };
}

export async function listOutreachTouches(db: Db): Promise<{ rows: OutreachTouch[]; truncated: boolean }> {
  const { data, error } = await db.from("lead_activities").select(TOUCH_COLUMNS).order("occurred_at", { ascending: false }).limit(TOUCH_LIMIT);
  if (error) throw new Error("Could not read outreach touches");
  const rows: OutreachTouch[] = [];
  for (const row of data ?? []) {
    if (row.voided_at || row.kind === "stage" || row.kind === "note" || !isTouchChannel(row.channel)) continue;
    rows.push({
      id: row.id,
      leadId: row.lead_id,
      channel: row.channel,
      outcome: (row.outcome as Outcome | null) ?? null,
      localDate: "",
      occurredAt: row.occurred_at,
      durationMinutes: row.duration_minutes,
      isFollowUp: row.is_follow_up,
      isReferralAsk: row.is_referral_ask,
      direction: row.direction === "inbound" || row.direction === "outbound" ? row.direction : null,
    });
  }
  return { rows, truncated: (data?.length ?? 0) >= TOUCH_LIMIT };
}

export async function listTallies(db: Db): Promise<{ rows: OutreachTally[]; truncated: boolean }> {
  const { data, error } = await db.from("outreach_tallies").select("day,channel,attempts,responses,conversations,positives,follow_ups,referral_asks,posts,prospects_researched,minutes").order("day", { ascending: false }).limit(TALLY_LIMIT);
  if (error) throw new Error("Could not read outreach tallies");
  return {
    truncated: (data?.length ?? 0) >= TALLY_LIMIT,
    rows: (data ?? []).map((row) => ({
      day: dayOf(row.day) ?? row.day,
      channel: row.channel,
      attempts: row.attempts,
      responses: row.responses,
      conversations: row.conversations,
      positives: row.positives,
      followUps: row.follow_ups,
      referralAsks: row.referral_asks,
      posts: row.posts,
      prospectsResearched: row.prospects_researched,
      minutes: row.minutes,
    })),
  };
}

export async function listPaidPayments(db: Db): Promise<{ clientId: string; amount: number; status: string }[]> {
  const { data, error } = await db.from("revenue_events").select("client_id,amount,status").eq("status", "paid").not("client_id", "is", null).limit(PAYMENT_LIMIT);
  if (error) throw new Error("Could not read paid revenue");
  return (data ?? []).flatMap((row) => (row.client_id ? [{ clientId: row.client_id, amount: Number(row.amount), status: row.status }] : []));
}

export async function listMarketingExpenses(db: Db): Promise<{ amount: number; expenseDate: string }[]> {
  const { data, error } = await db.from("expenses").select("amount,expense_date,category").eq("category", "marketing").limit(500);
  if (error) throw new Error("Could not read expenses");
  return (data ?? []).map((row) => ({ amount: Number(row.amount), expenseDate: row.expense_date }));
}

export async function searchBusinesses(db: Db, query: string): Promise<{ id: string; businessName: string }[]> {
  const escaped = query.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const { data, error } = await db.from("leads").select("id,business_name").ilike("business_name", `%${escaped}%`).order("business_name").limit(8);
  if (error) throw new Error("Could not search leads");
  return (data ?? []).map((row) => ({ id: row.id, businessName: row.business_name }));
}

export async function findLeadsByBusiness(db: Db, businessName: string): Promise<{ id: string }[]> {
  const { data, error } = await db.from("leads").select("id,business_name").ilike("business_name", businessName.replace(/[\\%_]/g, (ch) => `\\${ch}`)).limit(10);
  if (error) throw new Error("Could not match the lead");
  const wanted = businessName.trim().toLowerCase();
  return (data ?? []).filter((row) => row.business_name.trim().toLowerCase() === wanted).map((row) => ({ id: row.id }));
}

export interface TouchInsert {
  leadId: string;
  channel: TouchChannel;
  outcome: Outcome;
  kind: string;
  direction: "inbound" | "outbound";
  occurredAt: string;
  durationMinutes: number | null;
  isFollowUp: boolean;
  isReferralAsk: boolean;
  summary: string;
  actorType: string;
  actorName: string | null;
}

export async function insertTouch(db: Db, input: TouchInsert): Promise<string> {
  const { data, error } = await db
    .from("lead_activities")
    .insert({
      lead_id: input.leadId,
      channel: input.channel,
      outcome: input.outcome,
      kind: input.kind,
      direction: input.direction,
      occurred_at: input.occurredAt,
      duration_minutes: input.durationMinutes,
      is_follow_up: input.isFollowUp,
      is_referral_ask: input.isReferralAsk,
      summary: input.summary,
      actor_type: input.actorType,
      actor_name: input.actorName,
    })
    .select("id")
    .single();
  if (error && (isUndefinedColumn(error, "channel") || isUndefinedColumn(error, "outcome"))) throw new OutreachNotReadyError();
  if (error || !data) throw new Error("Could not log the touch");
  return data.id;
}

export async function readTouch(db: Db, id: string): Promise<{ id: string; leadId: string; occurredAt: string; outcome: string | null; voidedAt: string | null } | null> {
  const { data, error } = await db.from("lead_activities").select("id,lead_id,occurred_at,outcome,voided_at").eq("id", id).maybeSingle();
  if (error && isUndefinedColumn(error, "voided_at")) throw new OutreachNotReadyError();
  if (error) throw new Error("Could not read the touch");
  if (!data) return null;
  return { id: data.id, leadId: data.lead_id, occurredAt: data.occurred_at, outcome: data.outcome, voidedAt: data.voided_at };
}

export async function voidTouch(db: Db, id: string, at: string): Promise<boolean> {
  const { data, error } = await db.from("lead_activities").update({ voided_at: at }).eq("id", id).is("voided_at", null).select("id");
  if (error && isUndefinedColumn(error, "voided_at")) throw new OutreachNotReadyError();
  if (error) throw new Error("Could not undo the touch");
  return (data?.length ?? 0) > 0;
}

export async function touchesForLead(db: Db, leadId: string): Promise<{ id: string; occurredAt: string; outcome: string | null; channel: string | null; direction: string | null; kind: string; voidedAt: string | null; isFollowUp: boolean }[]> {
  const { data, error } = await db.from("lead_activities").select("id,occurred_at,outcome,channel,direction,kind,voided_at,is_follow_up").eq("lead_id", leadId).order("occurred_at", { ascending: true });
  if (error) throw new Error("Could not read the lead's touches");
  return (data ?? []).map((row) => ({
    id: row.id,
    occurredAt: row.occurred_at,
    outcome: row.outcome,
    channel: row.channel,
    direction: row.direction,
    kind: row.kind,
    voidedAt: row.voided_at,
    isFollowUp: row.is_follow_up,
  }));
}

export interface OutreachColumnPatch {
  industry?: string | null;
  outreachChannel?: string | null;
  firstContactedAt?: string | null;
  decisionMakerReached?: boolean | null;
  interestLevel?: string | null;
  conversationAt?: string | null;
  interestedAt?: string | null;
  meetingBookedAt?: string | null;
  meetingHeldAt?: string | null;
  proposalSentAt?: string | null;
  wonAt?: string | null;
  closedAmount?: number | null;
  monthlyPlanCents?: number | null;
  doNotContact?: boolean;
  followUpDate?: string | null;
  kind?: string | null;
  lastTouchAt?: string | null;
}

export async function patchOutreachColumns(db: Db, id: string, patch: OutreachColumnPatch): Promise<boolean> {
  const row: Database["public"]["Tables"]["leads"]["Update"] = {};
  if (patch.industry !== undefined) row.industry = patch.industry;
  if (patch.outreachChannel !== undefined) row.outreach_channel = patch.outreachChannel;
  if (patch.firstContactedAt !== undefined) row.first_contacted_at = patch.firstContactedAt;
  if (patch.decisionMakerReached !== undefined) row.decision_maker_reached = patch.decisionMakerReached;
  if (patch.interestLevel !== undefined) row.interest_level = patch.interestLevel;
  if (patch.conversationAt !== undefined) row.conversation_at = patch.conversationAt;
  if (patch.interestedAt !== undefined) row.interested_at = patch.interestedAt;
  if (patch.meetingBookedAt !== undefined) row.meeting_booked_at = patch.meetingBookedAt;
  if (patch.meetingHeldAt !== undefined) row.meeting_held_at = patch.meetingHeldAt;
  if (patch.proposalSentAt !== undefined) row.proposal_sent_at = patch.proposalSentAt;
  if (patch.wonAt !== undefined) row.won_at = patch.wonAt;
  if (patch.closedAmount !== undefined) row.closed_amount = patch.closedAmount;
  if (patch.monthlyPlanCents !== undefined) row.monthly_plan_cents = patch.monthlyPlanCents;
  if (patch.doNotContact !== undefined) row.do_not_contact = patch.doNotContact;
  if (patch.followUpDate !== undefined) row.follow_up_date = patch.followUpDate;
  if (patch.kind !== undefined) row.kind = patch.kind;
  if (patch.lastTouchAt !== undefined) row.last_touch_at = patch.lastTouchAt;
  if (Object.keys(row).length === 0) return true;
  const { data, error } = await db.from("leads").update(row).eq("id", id).select("id");
  if (error && isUndefinedColumn(error, Object.keys(row)[0] ?? "outreach_channel")) throw new OutreachNotReadyError();
  if (error) throw new Error("Could not save outreach fields");
  return (data?.length ?? 0) > 0;
}

export async function readOutreachLead(db: Db, id: string): Promise<LeadRow | null> {
  const { data, error } = await db.from("leads").select(LEAD_COLUMNS).eq("id", id).maybeSingle();
  if (error && isUndefinedColumn(error, "outreach_channel")) throw new OutreachNotReadyError();
  if (error) throw new Error("Could not read the lead");
  return (data as LeadRow | null) ?? null;
}

export interface TallyDelta {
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
  actorType: string;
  actorName: string | null;
}

const clamp = (n: number, max = 100000) => Math.max(0, Math.min(max, n));

/** Adds to the day+channel row. A unique clash retries once as an add, so two taps are not lost. */
export async function addTally(db: Db, delta: TallyDelta, attempt = 0): Promise<string> {
  const existing = await db.from("outreach_tallies").select("id,attempts,responses,conversations,positives,follow_ups,referral_asks,posts,prospects_researched,minutes").eq("day", delta.day).eq("channel", delta.channel).maybeSingle();
  if (existing.error && (isUndefinedColumn(existing.error, "attempts") || existing.error.code === "42P01" || existing.error.code === "PGRST205")) throw new OutreachNotReadyError();
  if (existing.error) throw new Error("Could not read the tally");
  const next = {
    attempts: clamp((existing.data?.attempts ?? 0) + delta.attempts),
    responses: clamp((existing.data?.responses ?? 0) + delta.responses),
    conversations: clamp((existing.data?.conversations ?? 0) + delta.conversations),
    positives: clamp((existing.data?.positives ?? 0) + delta.positives),
    follow_ups: clamp((existing.data?.follow_ups ?? 0) + delta.followUps),
    referral_asks: clamp((existing.data?.referral_asks ?? 0) + delta.referralAsks),
    posts: clamp((existing.data?.posts ?? 0) + delta.posts),
    prospects_researched: clamp((existing.data?.prospects_researched ?? 0) + delta.prospectsResearched),
    minutes: clamp((existing.data?.minutes ?? 0) + delta.minutes, 1440),
    actor_type: delta.actorType,
    actor_name: delta.actorName,
  };
  if (!existing.data) {
    const inserted = await db.from("outreach_tallies").insert({ day: delta.day, channel: delta.channel, ...next }).select("id").single();
    if (!inserted.error && inserted.data) return inserted.data.id;
    if (inserted.error?.code === "23505" && attempt < 2) return addTally(db, delta, attempt + 1);
    if (inserted.error && isUndefinedColumn(inserted.error, "channel")) throw new OutreachNotReadyError();
    throw new Error("Could not save the tally");
  }
  const { data, error } = await db.from("outreach_tallies").update(next).eq("id", existing.data.id).select("id");
  if (error) throw new Error("Could not save the tally");
  return data?.[0]?.id ?? existing.data.id;
}

/** Stamps won_at once, and saves the contracted amount and care plan when the owner sends them. */
export async function stampWonFacts(db: Db, id: string, facts: { at: string; closedAmount?: number | null; monthlyPlanCents?: number | null }): Promise<"ok" | "missing"> {
  const amounts: Database["public"]["Tables"]["leads"]["Update"] = {};
  if (facts.closedAmount !== undefined) amounts.closed_amount = facts.closedAmount;
  if (facts.monthlyPlanCents !== undefined) amounts.monthly_plan_cents = facts.monthlyPlanCents;
  if (Object.keys(amounts).length > 0) {
    const saved = await db.from("leads").update(amounts).eq("id", id).select("id");
    if (saved.error && (isUndefinedColumn(saved.error, "closed_amount") || isUndefinedColumn(saved.error, "monthly_plan_cents"))) return "missing";
    if (saved.error) throw new Error("Could not save the won amounts");
  }
  const stamped = await db.from("leads").update({ won_at: facts.at }).eq("id", id).is("won_at", null).select("id");
  if (stamped.error && isUndefinedColumn(stamped.error, "won_at")) return "missing";
  if (stamped.error) throw new Error("Could not save won_at");
  return "ok";
}

export async function stampProposalSent(db: Db, id: string, at: string): Promise<void> {
  const { error } = await db.from("leads").update({ proposal_sent_at: at }).eq("id", id).is("proposal_sent_at", null);
  if (error && isUndefinedColumn(error, "proposal_sent_at")) return;
  if (error) throw new Error("Could not save proposal_sent_at");
}
