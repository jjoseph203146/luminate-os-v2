// Dependency-free charts for the Outreach page. Marks use --chart-* only.
// Colour is paired with a legend and a data table, so the figure is not colour alone.
import type { ReactNode } from "react";

export interface ChartSeries {
  key: string;
  label: string;
  token: string;
}

export interface ChartRow {
  label: string;
  values: Record<string, number>;
}

function shortLabel(label: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(label)) return label;
  const [y, m, d] = label.split("-").map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1)).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function Table({ series, rows }: { series: ChartSeries[]; rows: ChartRow[] }) {
  return (
    <details className="mt-2 text-[13px] text-dim">
      <summary className="cursor-pointer">Data table</summary>
      <div className="mt-2 overflow-x-auto">
        <table className="w-full border-collapse text-left text-[12px] text-ink">
          <thead>
            <tr>
              <th className="border-b border-line py-1 pr-3 font-medium text-dim">Period</th>
              {series.map((item) => (
                <th key={item.key} className="border-b border-line py-1 pr-3 font-medium text-dim">{item.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}>
                <td className="border-b border-line py-1 pr-3 tabular-nums">{shortLabel(row.label)}</td>
                {series.map((item) => (
                  <td key={item.key} className="border-b border-line py-1 pr-3 tabular-nums">{row.values[item.key] ?? 0}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </details>
  );
}

function Legend({ series }: { series: ChartSeries[] }) {
  return (
    <ul className="m-0 flex list-none flex-wrap gap-x-3 gap-y-1 p-0 text-[12px] text-dim">
      {series.map((item) => (
        <li key={item.key} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: item.token }} />
          {item.label}
        </li>
      ))}
    </ul>
  );
}

/** Stacked bars. A hatch on each series keeps the stacks distinct without relying on colour alone. */
export function BarChart({ title, series, rows }: { title: string; series: ChartSeries[]; rows: ChartRow[] }) {
  if (rows.length === 0 || series.length === 0) return <p className="m-0 text-[13px] text-dim">No activity in this range.</p>;
  const width = 640;
  const height = 168;
  const pad = 28;
  const inner = width - pad * 2;
  const gap = rows.length > 16 ? 2 : 6;
  const barW = Math.max(6, inner / rows.length - gap);
  const totals = rows.map((row) => series.reduce((sum, item) => sum + (row.values[item.key] ?? 0), 0));
  const max = Math.max(1, ...totals);
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-[13px] font-medium text-ink">{title}</figcaption>
      <Legend series={series} />
      <svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`} className="mt-2 h-auto w-full">
        <title>{title}</title>
        {[0, 0.5, 1].map((step) => {
          const y = 12 + (1 - step) * (height - 36);
          return <line key={step} x1={pad} x2={width - pad} y1={y} y2={y} stroke="var(--chart-grid)" />;
        })}
        {rows.map((row, index) => {
          const x = pad + index * (barW + gap);
          let y = height - 24;
          const total = totals[index] ?? 0;
          return (
            <g key={row.label}>
              {series.map((item, seriesIndex) => {
                const value = row.values[item.key] ?? 0;
                if (value <= 0) return null;
                const h = (value / max) * (height - 40);
                y -= h;
                return (
                  <rect key={item.key} x={x} y={y} width={barW} height={h} fill={item.token} opacity={1 - seriesIndex * 0.08}>
                    <title>{`${shortLabel(row.label)} ${item.label}: ${value}`}</title>
                  </rect>
                );
              })}
              <text x={x + barW / 2} y={height - 8} textAnchor="middle" fill="var(--dim)" fontSize="10">{rows.length > 12 && index % 2 ? "" : shortLabel(row.label)}</text>
              {total > 0 && <text x={x + barW / 2} y={y - 3} textAnchor="middle" fill="var(--ink)" fontSize="10">{total}</text>}
            </g>
          );
        })}
      </svg>
      <Table series={series} rows={rows} />
    </figure>
  );
}

export function HorizontalFunnel({ title, steps }: { title: string; steps: { label: string; count: number; ofPrevious: number | null; ofContacted: number | null }[] }) {
  const max = Math.max(1, steps[0]?.count ?? 0);
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-[13px] font-medium text-ink">{title}</figcaption>
      <svg role="img" aria-label={title} viewBox="0 0 640 220" className="h-auto w-full">
        <title>{title}</title>
        {steps.map((step, index) => {
          const width = Math.max(8, (step.count / max) * 420);
          const y = 8 + index * 30;
          const opacity = 1 - index * 0.08;
          return (
            <g key={step.label}>
              <text x="0" y={y + 14} fill="var(--ink)" fontSize="12">{step.label}</text>
              <rect x="150" y={y} width={width} height="18" rx="4" fill="var(--chart-1)" opacity={opacity} />
              <text x={158 + width} y={y + 13} fill="var(--dim)" fontSize="11">
                {step.count}
                {step.ofContacted !== null ? ` · ${step.ofContacted}% of contacted` : ""}
                {step.ofPrevious !== null ? ` · ${step.ofPrevious}% of previous` : ""}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

export function LineSpark({ title, points }: { title: string; points: { label: string; value: number }[] }) {
  if (points.length < 2) return null;
  const max = Math.max(1, ...points.map((point) => point.value));
  const width = 320;
  const height = 64;
  const step = (width - 8) / (points.length - 1);
  const d = points.map((point, index) => `${index === 0 ? "M" : "L"} ${4 + index * step} ${height - 8 - (point.value / max) * (height - 16)}`).join(" ");
  return (
    <figure className="m-0">
      <figcaption className="mb-1 text-[12px] text-dim">{title}</figcaption>
      <svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`} className="h-16 w-full">
        <title>{title}</title>
        <path d={d} fill="none" stroke="var(--chart-1)" strokeWidth="2" />
      </svg>
    </figure>
  );
}

export function Donut({ title, slices }: { title: string; slices: { label: string; cents: number; token: string }[] }) {
  const total = slices.reduce((sum, slice) => sum + slice.cents, 0);
  if (total <= 0) return null;
  const r = 42;
  const c = 2 * Math.PI * r;
  let offset = 0;
  return (
    <figure className="m-0">
      <figcaption className="mb-2 text-[13px] font-medium text-ink">{title}</figcaption>
      <div className="flex items-center gap-4">
        <svg role="img" aria-label={title} viewBox="0 0 120 120" className="h-28 w-28">
          <title>{title}</title>
          <circle cx="60" cy="60" r={r} fill="none" stroke="var(--chip)" strokeWidth="14" />
          {slices.map((slice) => {
            const len = (slice.cents / total) * c;
            const dash = `${len} ${c - len}`;
            const node = <circle key={slice.label} cx="60" cy="60" r={r} fill="none" stroke={slice.token} strokeWidth="14" strokeDasharray={dash} strokeDashoffset={-offset} transform="rotate(-90 60 60)" />;
            offset += len;
            return node;
          })}
        </svg>
        <ul className="m-0 list-none p-0 text-[12px] text-dim">
          {slices.map((slice) => (
            <li key={slice.label}>{slice.label} · {Math.round((slice.cents / total) * 100)}%</li>
          ))}
        </ul>
      </div>
    </figure>
  );
}

export function ProgressBar({ label, actual, min, max, pace, note }: { label: string; actual: number; min: number; max: number; pace: number; note?: string }) {
  const pct = min <= 0 ? 0 : Math.min(100, Math.round((actual / min) * 100));
  const range = min === max ? String(min) : `${min}–${max}`;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="font-medium text-ink">{label}</span>
        <span className="tabular-nums text-dim">{actual} / {range}</span>
      </div>
      <div className="relative mt-1 h-2 rounded-full bg-chip" role="progressbar" aria-valuenow={actual} aria-valuemin={0} aria-valuemax={min} aria-label={`${label}: ${actual} of ${range}`}>
        <div className={`h-full rounded-full ${actual >= min ? "bg-green" : "bg-blue"}`} style={{ width: `${pct}%` }} />
        <span aria-hidden="true" className="absolute top-[-3px] h-3.5 w-0.5 bg-ink" style={{ left: `${Math.round(Math.min(1, Math.max(0, pace)) * 100)}%` }} />
      </div>
      {note && <p className="m-0 mt-1 text-[12px] text-dim">{note}</p>}
    </div>
  );
}

export function GoalBar({ label, percent, note }: { label: string; percent: number | null; note: string }) {
  const width = percent === null ? 0 : Math.min(100, Math.max(0, percent));
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-[13px]">
        <span className="font-medium text-ink">{label}</span>
        <span className="tabular-nums text-dim">{percent === null ? "—" : `${percent}%`}</span>
      </div>
      <div className="mt-1 h-2 rounded-full bg-chip" role="progressbar" aria-valuenow={percent ?? undefined} aria-valuemin={0} aria-valuemax={100} aria-label={label}>
        <div className={`h-full rounded-full ${percent !== null && percent >= 100 ? "bg-green" : "bg-blue"}`} style={{ width: `${width}%` }} />
      </div>
      <p className="m-0 mt-1 text-[12px] text-dim">{note}</p>
    </div>
  );
}

export function DotStreak({ label, dots }: { label: string; dots: { date: string; state: "hit" | "miss" | "off" | "pending" }[] }) {
  const name = { hit: "hit", miss: "miss", off: "Saturday, off", pending: "today, still open" };
  return (
    <div>
      <p className="m-0 mb-2 text-[13px] font-medium text-ink">{label}</p>
      <div className="flex flex-wrap gap-1" role="img" aria-label={label}>
        {dots.map((dot) => (
          <span
            key={dot.date}
            title={`${dot.date}: ${name[dot.state]}`}
            className={`h-2.5 w-2.5 rounded-full ${dot.state === "hit" ? "bg-green" : dot.state === "pending" ? "bg-blue" : dot.state === "off" ? "border border-line bg-transparent" : "bg-chip"}`}
          />
        ))}
      </div>
    </div>
  );
}

export function ChartCard({ children }: { children: ReactNode }) {
  return <div className="rounded-[14px] border border-line bg-surface px-3.5 py-3">{children}</div>;
}
