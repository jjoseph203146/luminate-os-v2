"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Sheet } from "@/ui/Sheet";
import { useToast } from "@/ui/Toast";
import { CHANNEL_LABEL, OUTCOME_LABEL, type Outcome, type TouchChannel } from "@/domains/outreach/types";
import { createQuickLeadAction, logTallyAction, logTouchAction, searchLeadsAction, voidTouchAction } from "./actions";

const CHANNELS: { id: TouchChannel | "post"; label: string }[] = [
  { id: "cold_call", label: "Cold Call" },
  { id: "instagram_dm", label: "IG DM" },
  { id: "facebook_dm", label: "FB DM" },
  { id: "warm_network", label: "Warm" },
  { id: "referral", label: "Referral" },
  { id: "post", label: "Post" },
];

const CALL_OUTCOMES: Outcome[] = ["no_answer", "voicemail", "gatekeeper", "reached", "conversation", "interested", "meeting_booked", "not_interested"];
const DM_OUTCOMES: Outcome[] = ["no_reply", "replied", "conversation", "interested", "meeting_booked", "not_interested"];

const chip = (on: boolean) =>
  `min-h-11 rounded-full border px-3 text-[14px] font-medium ${on ? "border-primary bg-primary text-on-primary" : "border-line bg-chip text-ink"}`;

type LeadPick = { id: string; businessName: string };

export function LogOutreach({
  open,
  today,
  preset,
}: {
  open: boolean;
  today: string;
  preset: LeadPick | null;
}) {
  const toast = useToast();
  const router = useRouter();
  const [shown, setShown] = useState(open);
  const [mode, setMode] = useState<"lead" | "tally">("lead");
  const [channel, setChannel] = useState<TouchChannel | "post">("cold_call");
  const [post, setPost] = useState<"facebook_post" | "instagram_post">("facebook_post");
  const [lead, setLead] = useState<LeadPick | null>(preset);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<LeadPick[]>([]);
  const [newName, setNewName] = useState("");
  const [outcome, setOutcome] = useState<Outcome>("no_answer");
  const [minutes, setMinutes] = useState(0);
  const [followUp, setFollowUp] = useState(false);
  const [referralAsk, setReferralAsk] = useState(false);
  const [day, setDay] = useState(today);
  const [busy, setBusy] = useState(false);
  const [attempts, setAttempts] = useState(0);
  const [responses, setResponses] = useState(0);
  const [conversations, setConversations] = useState(0);
  const [positives, setPositives] = useState(0);
  const [blockMinutes, setBlockMinutes] = useState(0);

  useEffect(() => {
    const stored = window.localStorage.getItem("luminate.outreach.channel");
    if (stored && CHANNELS.some((item) => item.id === stored)) setChannel(stored as TouchChannel | "post");
  }, []);

  useEffect(() => {
    if (preset) setLead(preset);
  }, [preset]);

  function chooseChannel(next: TouchChannel | "post") {
    setChannel(next);
    window.localStorage.setItem("luminate.outreach.channel", next);
    if (next === "instagram_dm" || next === "facebook_dm" || next === "warm_network" || next === "referral") setOutcome("no_reply");
    else if (next === "cold_call") setOutcome("no_answer");
  }

  useEffect(() => {
    if (query.trim().length < 2) {
      setHits([]);
      return;
    }
    const handle = setTimeout(() => {
      void searchLeadsAction(query.trim()).then(setHits);
    }, 200);
    return () => clearTimeout(handle);
  }, [query]);

  function close() {
    setShown(false);
    router.replace("/outreach", { scroll: false });
  }

  async function undo(id: string) {
    const result = await voidTouchAction(id);
    toast({ message: result.ok ? "Undone." : result.message });
    router.refresh();
  }

  async function save(again: boolean) {
    if (busy) return;
    setBusy(true);
    try {
      if (mode === "tally" || channel === "post") {
        const tallyChannel = channel === "post" ? post : channel;
        const result = await logTallyAction({
          day,
          channel: tallyChannel,
          attempts: channel === "post" ? 0 : attempts,
          responses,
          conversations,
          positives,
          posts: channel === "post" ? Math.max(1, attempts) : 0,
          minutes,
          referralAsks: channel === "referral" ? Math.max(attempts, 0) : 0,
        });
        if (!result.ok) {
          toast({ message: result.message });
          return;
        }
        if (blockMinutes > 0 && channel !== "post") {
          await logTallyAction({ day, channel: "block", minutes: blockMinutes });
        }
        toast({ message: channel === "post" ? "Logged a post." : "Tally added." });
        if (!again) close();
        else {
          setAttempts(0);
          setResponses(0);
          setConversations(0);
          setPositives(0);
        }
        router.refresh();
        return;
      }
      let chosen = lead;
      if (!chosen && newName.trim()) {
        const created = await createQuickLeadAction({ businessName: newName.trim(), channel });
        if (!created.ok) {
          toast({ message: created.message });
          return;
        }
        chosen = { id: created.id, businessName: created.businessName };
        setLead(chosen);
      }
      if (!chosen) {
        toast({ message: "Pick a lead, add one, or switch to Tally." });
        return;
      }
      const summary = `${CHANNEL_LABEL[channel]} · ${OUTCOME_LABEL[outcome]}`;
      const result = await logTouchAction({
        leadId: chosen.id,
        channel,
        outcome,
        summary,
        durationMinutes: minutes || null,
        isFollowUp: followUp,
        isReferralAsk: referralAsk || channel === "referral",
        occurredAt: `${day}T17:00:00.000Z`,
      });
      if (!result.ok) {
        toast({ message: result.message });
        return;
      }
      const touchId = result.id;
      toast({ message: `Logged: ${summary}`, undo: () => undo(touchId) });
      if (blockMinutes > 0) await logTallyAction({ day, channel: "block", minutes: blockMinutes });
      if (!again) close();
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  const outcomes = channel === "cold_call" || channel === "walk_in" ? CALL_OUTCOMES : DM_OUTCOMES;

  return (
    <>
      <button
        type="button"
        onClick={() => setShown(true)}
        className="fixed right-4 z-30 min-h-11 rounded-full bg-primary px-4 text-[14px] font-semibold text-on-primary bottom-[calc(58px+max(16px,env(safe-area-inset-bottom))+12px)] md:bottom-6"
      >
        Log outreach
      </button>
      <Sheet
        open={shown}
        onClose={close}
        title="Log outreach"
        header={
          <div role="tablist" aria-label="How to log" className="grid grid-cols-2 gap-0.5 rounded-[11px] bg-chip p-[3px]">
            {(["lead", "tally"] as const).map((value) => (
              <button key={value} type="button" role="tab" aria-selected={mode === value} onClick={() => setMode(value)} className={`h-10 rounded-[9px] text-[14px] font-semibold ${mode === value ? "bg-surface text-ink ring-1 ring-line" : "text-dim"}`}>
                {value === "lead" ? "By lead" : "Tally"}
              </button>
            ))}
          </div>
        }
      >
        <div className="flex flex-col gap-3 overflow-y-auto px-4 py-3">
          <div className="flex flex-wrap gap-2">
            {CHANNELS.map((item) => (
              <button key={item.id} type="button" className={chip(channel === item.id)} onClick={() => chooseChannel(item.id)}>{item.label}</button>
            ))}
          </div>
          {channel === "post" && (
            <div className="flex gap-2">
              <button type="button" className={chip(post === "facebook_post")} onClick={() => setPost("facebook_post")}>Facebook</button>
              <button type="button" className={chip(post === "instagram_post")} onClick={() => setPost("instagram_post")}>Instagram</button>
            </div>
          )}
          {mode === "lead" && channel !== "post" && (
            <>
              <label className="flex flex-col gap-1 text-[13px] text-dim">
                Business
                <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search business name" className="min-h-11 rounded-xl border border-line bg-field px-3 text-[15px] text-ink" />
              </label>
              {hits.length > 0 && (
                <div className="flex flex-col gap-1">
                  {hits.map((hit) => (
                    <button key={hit.id} type="button" onClick={() => { setLead(hit); setQuery(""); setHits([]); }} className="min-h-11 rounded-xl border border-line px-3 text-left text-[14px]">{hit.businessName}</button>
                  ))}
                </div>
              )}
              {lead && <p className="m-0 text-[14px] font-medium">Logging for {lead.businessName}</p>}
              <label className="flex flex-col gap-1 text-[13px] text-dim">
                Or new business
                <input value={newName} onChange={(event) => setNewName(event.target.value)} placeholder="Business name only" className="min-h-11 rounded-xl border border-line bg-field px-3 text-[15px] text-ink" />
              </label>
              <div className="flex flex-wrap gap-2">
                {outcomes.map((item) => (
                  <button key={item} type="button" className={chip(outcome === item)} onClick={() => setOutcome(item)}>{OUTCOME_LABEL[item]}</button>
                ))}
              </div>
              <div className="flex flex-wrap gap-2">
                <button type="button" className={chip(followUp)} onClick={() => setFollowUp((value) => !value)}>Follow-up</button>
                <button type="button" className={chip(referralAsk || channel === "referral")} onClick={() => setReferralAsk((value) => !value)}>Referral ask</button>
              </div>
            </>
          )}
          {mode === "tally" && channel !== "post" && (
            <div className="grid grid-cols-2 gap-2">
              <Stepper label="Attempts" value={attempts} onChange={setAttempts} />
              <Stepper label="Responses" value={responses} onChange={setResponses} />
              <Stepper label="Conversations" value={conversations} onChange={setConversations} />
              <Stepper label="Positive" value={positives} onChange={setPositives} />
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Stepper label="Minutes" value={minutes} onChange={setMinutes} />
            <Stepper label="Minutes today" value={blockMinutes} onChange={setBlockMinutes} />
          </div>
          <label className="flex flex-col gap-1 text-[13px] text-dim">
            Date
            <input type="date" value={day} onChange={(event) => setDay(event.target.value)} className="min-h-11 rounded-xl border border-line bg-field px-3 text-[15px] text-ink" />
          </label>
          <p className="m-0 text-[12px] leading-snug text-dim">A tally is for touches you did not also log on a lead. Logging both counts them twice.</p>
          <div className="flex gap-2 pb-2">
            <button type="button" disabled={busy} onClick={() => void save(false)} className="min-h-11 flex-1 rounded-xl bg-primary text-[15px] font-semibold text-on-primary">Save</button>
            <button type="button" disabled={busy} onClick={() => void save(true)} className="min-h-11 flex-1 rounded-xl border border-line bg-chip text-[15px] font-semibold text-ink">Save & log another</button>
          </div>
        </div>
      </Sheet>
    </>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (n: number) => void }) {
  return (
    <div className="rounded-xl border border-line px-3 py-2">
      <div className="text-[12px] text-dim">{label}</div>
      <div className="mt-1 flex items-center justify-between">
        <button type="button" aria-label={`Decrease ${label}`} className="grid h-11 w-11 place-items-center rounded-lg bg-chip text-[20px]" onClick={() => onChange(Math.max(0, value - 1))}>−</button>
        <span className="tabular-nums text-[18px] font-semibold">{value}</span>
        <button type="button" aria-label={`Increase ${label}`} className="grid h-11 w-11 place-items-center rounded-lg bg-chip text-[20px]" onClick={() => onChange(value + 1)}>+</button>
      </div>
    </div>
  );
}
