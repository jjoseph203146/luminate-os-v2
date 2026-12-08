// Input checks for outreach logging. The bot and the quick-log sheet share these rules.
import { z } from "zod";
import { isValidIsoDate } from "@/platform/calendar/business-days";
import { ACTIVITY_KINDS, OUTCOMES, TALLY_CHANNELS, TOUCH_CHANNELS } from "./types";

const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
// eslint-disable-next-line no-control-regex
const oneLine = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim();

const id = z.preprocess((v) => str(v).trim(), z.uuid("That lead was not recognised."));

const optionalId = z.preprocess((v) => oneLine(str(v)) || null, z.uuid("That lead was not recognised.").nullable());

const businessName = z.preprocess((v) => oneLine(str(v)) || null, z.string().min(1).max(150).nullable());

const day = z.preprocess((v) => oneLine(str(v)), z.string().refine(isValidIsoDate, "Enter the day as a real date."));

const when = z.preprocess((v) => {
  const s = oneLine(str(v));
  if (!s) return null;
  const at = Date.parse(s);
  return Number.isNaN(at) ? s : new Date(at).toISOString();
}, z.string().refine((s) => !Number.isNaN(Date.parse(s)), "Enter the time as a date and time.").nullable());

const flag = z.preprocess((v) => {
  if (v === true || v === 1) return true;
  if (typeof v === "string") {
    const s = v.trim().toLowerCase();
    return s === "yes" || s === "on" || s === "true" || s === "1";
  }
  return false;
}, z.boolean());

const count = (label: string, min: number) =>
  z.preprocess((v) => {
    if (v === undefined || v === null || v === "") return undefined;
    const n = typeof v === "number" ? v : Number(oneLine(str(v)));
    return Number.isInteger(n) ? n : v;
  }, z.number().int(`${label} must be a whole number.`).min(min, `${label} is out of range.`).max(10000, `${label} is out of range.`).optional());

export const activityCreateSchema = z
  .object({
    leadId: optionalId.optional(),
    businessName: businessName.optional(),
    channel: z.enum(TOUCH_CHANNELS, "Pick a channel."),
    outcome: z.enum(OUTCOMES, "Pick an outcome."),
    kind: z.enum(ACTIVITY_KINDS).optional(),
    occurredAt: when.optional(),
    durationMinutes: z.preprocess((v) => {
      if (v === undefined || v === null || v === "") return null;
      const n = typeof v === "number" ? v : Number(oneLine(str(v)));
      return Number.isInteger(n) ? n : v;
    }, z.number().int().min(0).max(480).nullable()),
    isFollowUp: flag.optional(),
    isReferralAsk: flag.optional(),
    summary: z.preprocess((v) => oneLine(str(v)), z.string().min(1, "Enter a short summary.").max(300, "Summary is too long.")),
  })
  .refine((v) => v.leadId || v.businessName, { message: "Send a lead id or a business name. A touch is not logged against a new lead from this operation." });

export type ActivityCreateInput = z.infer<typeof activityCreateSchema>;

const TALLY_FIELDS = ["attempts", "responses", "conversations", "positives", "followUps", "referralAsks", "posts", "prospectsResearched", "minutes"] as const;

function tallyShape(min: number) {
  return {
    day,
    channel: z.enum(TALLY_CHANNELS, "Pick a channel."),
    attempts: count("Attempts", min),
    responses: count("Responses", min),
    conversations: count("Conversations", min),
    positives: count("Positive responses", min),
    followUps: count("Follow-ups", min),
    referralAsks: count("Referral asks", min),
    posts: count("Posts", min),
    prospectsResearched: count("Prospects researched", min),
    minutes: count("Minutes", min === 0 ? 0 : -1440),
  };
}

export const tallyAddSchema = z.object(tallyShape(0)).refine((v) => TALLY_FIELDS.some((key) => (v[key] ?? 0) > 0), { message: "Send at least one count to add." });

export type TallyAddInput = z.infer<typeof tallyAddSchema>;

/** Owner steppers can subtract. The stored tally never goes below zero. */
export const tallyAdjustSchema = z.object(tallyShape(-10000)).refine((v) => TALLY_FIELDS.some((key) => (v[key] ?? 0) !== 0), {
  message: "Send at least one count to add.",
});

export const voidActivitySchema = z.object({ id: z.preprocess((v) => str(v).trim(), z.uuid("That touch was not recognised.")) });

export const quickLeadSchema = z.object({
  businessName: z.preprocess((v) => oneLine(str(v)), z.string().min(1, "Enter the business name.").max(150, "Business name is too long.")),
  channel: z.enum(TOUCH_CHANNELS, "Pick a channel."),
});

export const doNotContactSchema = z.object({
  id,
  doNotContact: flag,
});

export const leadSearchSchema = z.object({
  q: z.preprocess((v) => oneLine(str(v)), z.string().min(1).max(80)),
});
