import Link from "next/link";
import { money } from "@/domains/money/rules";
import { formatRate } from "@/domains/outreach/rules";
import { CHANNEL_CHART, type OutreachModel, type OutreachRange, type OutreachTab } from "@/domains/outreach/types";
import { BarChart, ChartCard, Donut, DotStreak, GoalBar, HorizontalFunnel, LineSpark, ProgressBar } from "@/ui/charts/charts";
import { EmptyNote, Group, ListRow, SectionHead } from "@/ui/kit";
import { PageTitle } from "@/ui/shell/PageTitle";
import { LogOutreach } from "./LogOutreach";

const TABS: { id: OutreachTab; short: string; full: string }[] = [
  { id: "overview", short: "Overview", full: "Overview" },
  { id: "cold", short: "Cold", full: "Cold Outreach" },
  { id: "warm", short: "Warm", full: "Warm Outreach" },
  { id: "marketing", short: "Marketing", full: "Marketing" },
  { id: "pipeline", short: "Pipeline", full: "Pipeline & Follow-ups" },
];

const RANGES: { id: OutreachRange; label: string }[] = [
  { id: "7d", label: "7d" },
  { id: "4w", label: "4w" },
  { id: "12w", label: "12w" },
  { id: "all", label: "All" },
];

function href(model: OutreachModel, patch: Partial<{ tab: OutreachTab; range: OutreachRange; grain: "day" | "week"; cohort: "period" | "all" }>): string {
  const query = new URLSearchParams({
    tab: patch.tab ?? model.tab,
    range: patch.range ?? model.range,
    grain: patch.grain ?? model.grain,
    cohort: patch.cohort ?? model.cohort,
  });
  return `/outreach?${query.toString()}`;
}

function asOf(iso: string, timeZone: string): string {
  const instant = new Date(iso);
  if (Number.isNaN(instant.getTime())) return "time unavailable";
  try {
    return instant.toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZone, timeZoneName: "short" });
  } catch {
    return "time unavailable";
  }
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-[14px] border border-line bg-surface px-3.5 py-3">
      <div className="text-[12px] font-semibold uppercase tracking-[.08em] text-dim">{label}</div>
      <div className="text-[22px] font-semibold leading-tight tracking-[-.02em] tabular-nums text-ink">{value}</div>
      {note && <div className="text-[12px] leading-snug text-dim">{note}</div>}
    </div>
  );
}

function rateNote(model: OutreachModel["rates"]["contact"]): string | undefined {
  return model.smallSample ? "Small sample" : undefined;
}

function moneyOrDash(cents: number | null): string {
  return cents === null ? "—" : money(cents);
}

export function OutreachView({ model, preset, logOpen }: { model: OutreachModel; preset: { id: string; businessName: string } | null; logOpen: boolean }) {
  const tab = model.tab;
  const show = (name: "today" | "activity" | "rates" | "funnel" | "revenue" | "hour" | "channels" | "targets" | "follow" | "goal" | "cost" | "efficiency") => {
    if (tab === "overview") return true;
    if (tab === "cold" || tab === "warm") return name !== "today" && name !== "cost" && name !== "efficiency" && name !== "goal" && name !== "channels" && name !== "follow";
    if (tab === "marketing") return name === "activity" || name === "rates" || name === "funnel" || name === "revenue" || name === "targets" || name === "cost";
    return name === "funnel" || name === "revenue" || name === "goal" || name === "channels" || name === "follow" || name === "targets" || name === "efficiency" || name === "rates";
  };
  const targets = model.targets.rows.filter((row) => row.tabs.includes(tab));
  const followRows = tab === "overview" ? model.followUps.rows.slice(0, 3) : model.followUps.rows.slice(0, 40);
  const spark = model.activity.bars.map((row) => ({
    label: row.label,
    value: Object.values(row.values).reduce((sum, n) => sum + n, 0),
  }));

  return (
    <>
      <PageTitle title="Outreach" sub={`${model.periodLabel} · week starts Sunday`} />
      <div className="flex flex-col gap-5 pb-24">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="group" aria-label="Range" className="grid grid-cols-4 gap-0.5 rounded-[11px] bg-chip p-[3px]">
            {RANGES.map((item) => (
              <Link key={item.id} href={href(model, { range: item.id })} className={`flex h-10 items-center justify-center rounded-[9px] px-3 text-[14px] font-semibold ${model.range === item.id ? "bg-surface text-ink ring-1 ring-line" : "text-dim"}`}>{item.label}</Link>
            ))}
          </div>
          <p className="m-0 text-[12px] text-dim">As of {asOf(model.generatedAt, model.timeZone)}</p>
        </div>

        <div role="tablist" aria-label="Outreach sections" className="no-scrollbar sticky top-0 z-[5] -mx-4 flex gap-0.5 overflow-x-auto border-b border-line bg-canvas px-4 md:top-[60px] md:mx-0 md:px-0">
          {TABS.map((item) => {
            const on = tab === item.id;
            return (
              <Link key={item.id} href={href(model, { tab: item.id })} role="tab" aria-selected={on} className={`flex h-[46px] flex-none items-center border-b-2 px-3 text-[14px] ${on ? "border-ink font-semibold text-ink" : "border-transparent font-medium text-dim"}`}>
                <span className="md:hidden">{item.short}</span>
                <span className="hidden md:inline">{item.full}</span>
              </Link>
            );
          })}
        </div>

        {model.truncated && <p className="m-0 rounded-xl border border-line bg-surface px-3.5 py-3 text-[13px] text-dim">A list was cut off while reading, so these figures are incomplete.</p>}

        {show("today") && (
          <section className="flex flex-col gap-3">
            <SectionHead title="Today" count={model.todayStrip.minimumHit ? "Minimum hit" : "Still open"} countTone={model.todayStrip.minimumHit ? "text-green" : "text-dim"} />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
              <Stat label="Calls" value={String(model.todayStrip.calls)} note="Need 3, or 5 DMs" />
              <Stat label="DMs" value={String(model.todayStrip.igDms + model.todayStrip.fbDms)} note="Instagram and Facebook" />
              <Stat label="Warm" value={String(model.todayStrip.warm)} note="Need at least 1" />
            </div>
            <ChartCard>
              <p className="m-0 text-[14px] font-medium">{model.streak.current} day streak · best {model.streak.best}</p>
              <p className="m-0 mt-1 text-[12px] text-dim">A day hits with one warm message and either 3 calls or 5 DMs. Saturday never counts and never breaks the streak.</p>
              <div className="mt-3">
                <DotStreak label="Last 28 days" dots={model.streak.dots} />
              </div>
            </ChartCard>
          </section>
        )}

        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Prospects contacted" value={String(model.prospectsContacted)} note={`${model.prospectsAdded} added · ${model.prospectsResearched} researched`} />
          <Stat label="Touchpoints" value={String(model.activity.touchpoints)} note="Posts are not included" />
          {(tab === "overview" || tab === "cold") && <Stat label="Calls" value={String(model.activity.calls)} />}
          {(tab === "overview" || tab === "cold") && <Stat label="Cold DMs" value={String(model.activity.igDms + model.activity.fbDms)} note={`${model.activity.igDms} IG · ${model.activity.fbDms} FB`} />}
          {(tab === "overview" || tab === "warm") && <Stat label="Warm messages" value={String(model.activity.warm)} />}
          {(tab === "overview" || tab === "warm") && <Stat label="Referral asks" value={String(model.activity.referralAsks)} />}
          {(tab === "overview" || tab === "marketing") && <Stat label="Posts" value={String(model.activity.posts)} note={`${model.activity.fbPosts} FB · ${model.activity.igPosts} IG`} />}
          <Stat label="Contact rate" value={formatRate(model.rates.contact)} note={rateNote(model.rates.contact)} />
          <Stat label="Response rate" value={formatRate(model.rates.response)} note={rateNote(model.rates.response)} />
          {tab !== "marketing" && <Stat label="Conversation rate" value={formatRate(model.rates.conversation)} note={rateNote(model.rates.conversation)} />}
          {tab !== "marketing" && <Stat label="Positive response" value={formatRate(model.rates.positive)} note="Of replies" />}
          {(tab === "overview" || tab === "pipeline") && <Stat label="Follow-up response" value={formatRate(model.rates.followUpResponse)} />}
          <Stat label="Conversations" value={String(model.counts.conversations)} />
          <Stat label="Interested leads" value={String(model.counts.interestedLeads)} />
          <Stat label="Meetings booked" value={String(model.counts.meetingsBooked)} note={`${model.counts.meetingsHeld} held`} />
          <Stat label="Proposals" value={String(model.counts.proposals)} />
          <Stat label="Won" value={String(model.counts.wins)} note="Marked Won in the app" />
          <Stat label="Close rate" value={formatRate(model.funnel.closeRate)} note="Won ÷ proposals" />
          <Stat label="Prospect to client" value={formatRate(model.funnel.prospectToClient)} />
        </div>

        {show("activity") && (
          <ChartCard>
            <div className="mb-3 flex gap-2">
              <Link href={href(model, { grain: "day" })} className={`rounded-full px-3 py-1 text-[13px] font-medium ${model.grain === "day" ? "bg-surface text-ink ring-1 ring-line" : "text-dim"}`}>Day</Link>
              <Link href={href(model, { grain: "week" })} className={`rounded-full px-3 py-1 text-[13px] font-medium ${model.grain === "week" ? "bg-surface text-ink ring-1 ring-line" : "text-dim"}`}>Week</Link>
            </div>
            <BarChart title="Activity" series={model.activity.series} rows={model.activity.bars} />
            <div className="mt-3">
              <LineSpark title="Touchpoints in this range" points={spark} />
            </div>
          </ChartCard>
        )}

        {show("funnel") && (
          <ChartCard>
            <div className="mb-2 flex gap-2">
              <Link href={href(model, { cohort: "period" })} className={`rounded-full px-3 py-1 text-[13px] font-medium ${model.cohort === "period" ? "bg-surface text-ink ring-1 ring-line" : "text-dim"}`}>This range</Link>
              <Link href={href(model, { cohort: "all" })} className={`rounded-full px-3 py-1 text-[13px] font-medium ${model.cohort === "all" ? "bg-surface text-ink ring-1 ring-line" : "text-dim"}`}>All time</Link>
            </div>
            <HorizontalFunnel title="Funnel" steps={model.funnel.steps} />
          </ChartCard>
        )}

        {show("revenue") && (
          <section className="flex flex-col gap-3">
            <SectionHead title="Revenue" />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <Stat label="Closed, contracted" value={moneyOrDash(model.revenue.closedCents)} note={model.revenue.unvaluedWins > 0 ? `${model.revenue.unvaluedWins} wins have no amount` : "Not cash received"} />
              <Stat label="Paid so far" value={money(model.revenue.paidCents)} note="Paid invoices for linked clients" />
              <Stat label="Average deal" value={moneyOrDash(model.revenue.averageCents)} />
              <Stat label="New MRR, planned" value={money(model.revenue.newMrrCents)} note="Until billing starts" />
              <Stat label="Per prospect" value={moneyOrDash(model.revenue.perProspectCents)} />
            </div>
            {show("goal") && (
              <ChartCard>
                <GoalBar
                  label="Care MRR toward $1,000/mo"
                  percent={model.goal.percent}
                  note={model.goal.mrrCents === null ? "Stripe MRR is unavailable. The Money page uses the same goal." : `${money(model.goal.mrrCents)} now · ${money(model.goal.remainingCents ?? 0)} to go · ${money(model.goal.plannedMrrCents)} planned from wins in this range`}
                />
              </ChartCard>
            )}
            {model.revenue.byChannel.length > 0 && (
              <ChartCard>
                <Donut title="Closed amount by channel" slices={model.revenue.byChannel.map((row) => ({ label: row.label, cents: row.cents, token: CHANNEL_CHART[row.key as keyof typeof CHANNEL_CHART] ?? "var(--chart-neutral)" }))} />
              </ChartCard>
            )}
          </section>
        )}

        {show("hour") && (
          <ChartCard>
            <p className="m-0 text-[13px] font-medium text-ink">Revenue per outreach hour {model.efficiency.hoursEstimated ? "(estimated)" : ""}</p>
            <p className="m-0 mt-1 text-[22px] font-semibold tabular-nums">{model.efficiency.needsHours ? "Needs hours" : moneyOrDash(model.efficiency.perHourCents)}</p>
            <p className="m-0 mt-1 text-[12px] text-dim">4-week rolling {model.efficiency.rollingPerHourCents === null ? "needs hours" : money(model.efficiency.rollingPerHourCents)}. Uses the day's minute block when one was logged, otherwise touch and tally minutes.</p>
          </ChartCard>
        )}

        {show("efficiency") && (
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Days to close" value={model.efficiency.daysMedian === null ? "—" : String(model.efficiency.daysMedian)} note={model.efficiency.daysMean === null ? "Median" : `Median · mean ${model.efficiency.daysMean}`} />
            <Stat label="Follow-ups to close" value={model.efficiency.followUpsMedian === null ? "—" : String(model.efficiency.followUpsMedian)} note="Median before won" />
          </div>
        )}

        {show("cost") && (
          <div className="grid grid-cols-2 gap-3">
            <Stat label="Cost per lead" value={model.efficiency.costPerLeadCents === null ? "Not tracked" : money(model.efficiency.costPerLeadCents)} note="Marketing expenses" />
            <Stat label="Cost per acquisition" value={model.efficiency.costPerAcquisitionCents === null ? "Not tracked" : money(model.efficiency.costPerAcquisitionCents)} />
          </div>
        )}

        {show("channels") && (
          <section>
            <SectionHead title={tab === "overview" ? "Channels" : "Channel comparison"} />
            <Group>
              <div className="overflow-x-auto">
                <table className="w-full min-w-[720px] border-collapse text-left text-[13px]">
                  <thead>
                    <tr className="text-[12px] text-dim">
                      {["Channel", "Attempts", "Response", "Conversations", "Interested", "Meetings", "Proposals", "Wins", "Win rate", "Closed", "Minutes", "$ / hour"].map((heading) => (
                        <th key={heading} className="border-b border-line px-3 py-2 font-medium">{heading}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {model.channels.filter((row) => !row.hidden).map((row) => (
                      <tr key={row.key}>
                        <td className="border-b border-line px-3 py-2 font-medium">{row.label}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.attempts}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{formatRate(row.response)}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.conversations}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.interested}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.meetings}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.proposals}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.wins}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{formatRate(row.winRate)}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{moneyOrDash(row.closedCents)}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{row.minutes}</td>
                        <td className="border-b border-line px-3 py-2 tabular-nums">{moneyOrDash(row.perHourCents)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Group>
          </section>
        )}

        {show("targets") && targets.length > 0 && (
          <section className="flex flex-col gap-3">
            <SectionHead title="This week" />
            <p className="m-0 text-[12px] text-dim">Experimental, not benchmarks. The mark on each bar is the pace through today. Saturday is off.</p>
            <ChartCard>
              <div className="flex flex-col gap-3">
                {targets.map((row) => (
                  <ProgressBar key={row.key} label={row.label} actual={row.actual} min={row.min} max={row.max} pace={model.targets.pace} note={row.note} />
                ))}
              </div>
            </ChartCard>
          </section>
        )}

        {show("follow") && (
          <section>
            <SectionHead title="Follow-ups" count={String(model.followUps.overdue + model.followUps.today + model.followUps.upcoming)} />
            <p className="m-0 mb-2 text-[12px] text-dim">{model.followUps.overdue} overdue · {model.followUps.today} today · {model.followUps.upcoming} in the next 7 days. Lost, Won, and do-not-contact leads are left out.</p>
            <Group>
              {followRows.length === 0 ? <EmptyNote>No follow-ups in the next 7 days.</EmptyNote> : followRows.map((row) => (
                <ListRow
                  key={row.id}
                  href={row.href}
                  icon="schedule"
                  tone={row.bucket === "overdue" ? "red" : row.bucket === "today" ? "amber" : "blue"}
                  title={row.businessName}
                  sub={`${row.channelLabel} · ${row.lastOutcomeLabel}${row.daysSinceTouch === null ? "" : ` · ${row.daysSinceTouch}d since touch`}`}
                  pill={row.bucket === "overdue" ? "Overdue" : row.bucket === "today" ? "Today" : row.dueOn}
                  pillTone={row.bucket === "overdue" ? "red" : row.bucket === "today" ? "amber" : "gray"}
                />
              ))}
            </Group>
          </section>
        )}
      </div>
      <LogOutreach open={logOpen} today={model.today} preset={preset} />
    </>
  );
}
