'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, RefreshCw, Table2, BarChart3 } from 'lucide-react';
import { FEE_TYPES, inr, stageLabel } from '@/lib/brands-projects';
import type { Report } from '@/lib/reports';

// Chart colours: default validated categorical slots 1 and 2.
const C_COLLECTED = '#257de0';
const C_INVOICED = '#f47230';

const card = 'bg-white border border-stone-200/80 rounded-xl shadow-[0_1px_2px_rgba(28,25,23,0.04)]';
const feeTypeLabel = (v: string) => FEE_TYPES.find((f) => f.value === v)?.label || v;
const days = (d: number | null) => (d == null ? '—' : `${d} day${d === 1 ? '' : 's'}`);

/** Compact ₹ for axes: 2.5L, 1.2Cr. */
function shortInr(v: number) {
  const f = (x: number, d: number) => x.toFixed(d).replace(/\.0$/, '');
  if (v >= 1e7) return `₹${f(v / 1e7, v >= 1e8 ? 0 : 1)}Cr`;
  if (v >= 1e5) return `₹${f(v / 1e5, v >= 1e6 ? 0 : 1)}L`;
  if (v >= 1e3) return `₹${Math.round(v / 1e3)}k`;
  return `₹${Math.round(v)}`;
}
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((x) => x >= v) || v;
}

function Kpi({ label, value, sub, tone }: { label: string; value: string; sub?: string; tone?: 'green' | 'amber' | 'red' }) {
  const color = tone === 'green' ? 'text-emerald-700' : tone === 'amber' ? 'text-amber-700' : tone === 'red' ? 'text-red-700' : 'text-stone-900';
  return (
    <div className={`${card} p-4 min-w-0`}>
      <div className="text-xs text-stone-500">{label}</div>
      <div className={`text-2xl tracking-tight font-semibold tabular-nums mt-0.5 truncate ${color}`}>{value}</div>
      {sub && <div className="text-[11px] text-stone-500 mt-0.5 truncate">{sub}</div>}
    </div>
  );
}

function RevenueChart({ months }: { months: Report['months'] }) {
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const W = 960, H = 260, L = 52, R = 8, T = 12, B = 28;
  const max = niceMax(Math.max(...months.map((m) => Math.max(m.invoiced, m.collected)), 0));
  const iw = (W - L - R) / months.length;
  const bw = Math.min(14, (iw - 10) / 2);
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const total = months.reduce((s, m) => s + m.invoiced + m.collected, 0);

  return (
    <div className={`${card} p-5`}>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <div>
          <div className="text-sm font-semibold text-stone-900">Revenue, last 12 months</div>
          <div className="flex items-center gap-4 mt-1 text-xs text-stone-600">
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: C_INVOICED }} />Invoiced</span>
            <span className="inline-flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-sm" style={{ background: C_COLLECTED }} />Collected</span>
          </div>
        </div>
        <button onClick={() => setTable((t) => !t)} className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 border border-stone-200 rounded-lg px-2.5 py-1.5 hover:border-stone-300">
          {table ? <><BarChart3 className="w-3.5 h-3.5" /> Chart</> : <><Table2 className="w-3.5 h-3.5" /> Table</>}
        </button>
      </div>

      {table ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-[11px] text-stone-500 uppercase tracking-wide"><tr><th className="text-left font-semibold py-1.5">Month</th><th className="text-right font-semibold py-1.5">Invoiced</th><th className="text-right font-semibold py-1.5">Collected</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {[...months].reverse().map((m) => (
                <tr key={m.key}><td className="py-1.5 text-stone-700">{m.label}</td><td className="py-1.5 text-right tabular-nums">{inr(m.invoiced)}</td><td className="py-1.5 text-right tabular-nums">{inr(m.collected)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : total === 0 ? (
        <p className="text-sm text-stone-400 py-10 text-center">No invoiced or collected fees yet. Mark fees invoiced and received on each project and they show up here.</p>
      ) : (
        <div className="overflow-x-auto -mx-1 px-1" ref={(el) => { if (el) el.scrollLeft = el.scrollWidth; }}><div className="relative min-w-[640px]">
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label="Invoiced and collected revenue by month">
            {ticks.map((t) => (
              <g key={t}>
                <line x1={L} x2={W - R} y1={y(t)} y2={y(t)} stroke="#e7e5e4" strokeWidth={1} />
                <text x={L - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#78716c">{shortInr(t)}</text>
              </g>
            ))}
            {months.map((m, i) => {
              const cx = L + iw * i + iw / 2;
              const bar = (v: number, x: number, color: string) => {
                if (v <= 0) return null;
                const top = y(v); const h = Math.max(2, y(0) - top); const r = Math.min(4, h, bw / 2);
                return <path d={`M${x},${y(0)} V${y(0) - h + r} Q${x},${y(0) - h} ${x + r},${y(0) - h} H${x + bw - r} Q${x + bw},${y(0) - h} ${x + bw},${y(0) - h + r} V${y(0)} Z`} fill={color} opacity={hover == null || hover === i ? 1 : 0.35} />;
              };
              return (
                <g key={m.key}>
                  {bar(m.invoiced, cx - bw - 1, C_INVOICED)}
                  {bar(m.collected, cx + 1, C_COLLECTED)}
                  <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill="#78716c">{m.label.split(' ')[0]}</text>
                  <rect x={L + iw * i} y={T} width={iw} height={H - T - B} fill="transparent" onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)} onFocus={() => setHover(i)} onBlur={() => setHover(null)} tabIndex={0} aria-label={`${m.label}: invoiced ${inr(m.invoiced)}, collected ${inr(m.collected)}`} />
                </g>
              );
            })}
            <line x1={L} x2={W - R} y1={y(0)} y2={y(0)} stroke="#a8a29e" strokeWidth={1} />
          </svg>
          {hover != null && (
            <div className="pointer-events-none absolute top-0 bg-white border border-stone-200 shadow-lg rounded-lg px-3 py-2 text-xs"
              style={{ left: `clamp(0px, calc(${((L + iw * hover + iw / 2) / W) * 100}% - 80px), calc(100% - 160px))`, width: 160 }}>
              <div className="font-semibold text-stone-900 mb-1">{months[hover].label}</div>
              <div className="flex justify-between gap-2 text-stone-600"><span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: C_INVOICED }} />Invoiced</span><span className="tabular-nums text-stone-900">{inr(months[hover].invoiced)}</span></div>
              <div className="flex justify-between gap-2 text-stone-600"><span className="inline-flex items-center gap-1"><span className="w-2 h-2 rounded-sm" style={{ background: C_COLLECTED }} />Collected</span><span className="tabular-nums text-stone-900">{inr(months[hover].collected)}</span></div>
            </div>
          )}
        </div></div>
      )}
    </div>
  );
}

function HBar({ value, max, color = C_COLLECTED }: { value: number; max: number; color?: string }) {
  return (
    <div className="h-2 bg-stone-100 rounded-full overflow-hidden">
      <div className="h-full rounded-full" style={{ width: `${max ? Math.max(value > 0 ? 3 : 0, (value / max) * 100) : 0}%`, background: color }} />
    </div>
  );
}

function SplitTable({ title, rows, labelOf }: { title: string; rows: Report['byBrand']; labelOf?: (k: string) => string }) {
  const max = Math.max(...rows.map((r) => r.collected + r.pending), 0);
  return (
    <div className={`${card} p-5`}>
      <div className="text-sm font-semibold text-stone-900 mb-3">{title}</div>
      {rows.length === 0 ? <p className="text-sm text-stone-400">No fees recorded yet.</p> : (
        <ul className="space-y-3">
          {rows.map((r) => (
            <li key={r.key}>
              <div className="flex justify-between gap-3 text-sm mb-1">
                <span className="text-stone-800 truncate">{labelOf ? labelOf(r.key) : r.key}</span>
                <span className="tabular-nums text-stone-900 flex-shrink-0">{inr(r.collected)} <span className="text-stone-400">+ {inr(r.pending)} pending</span></span>
              </div>
              <div className="flex h-2 bg-stone-100 rounded-full overflow-hidden gap-[2px]">
                {r.collected > 0 && <div className="h-full rounded-l-full" style={{ width: `${(r.collected / max) * 100}%`, background: C_COLLECTED }} />}
                {r.pending > 0 && <div className="h-full rounded-r-full" style={{ width: `${(r.pending / max) * 100}%`, background: '#a8c9f0' }} />}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function ReportsClient() {
  const [data, setData] = useState<{ report: Report; names: Record<number, string>; generatedAt: string } | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/internal/reports').then((r) => r.json())
      .then((d) => { if (cancelled) return; if (d.success) { setData(d); setError(''); } else setError(d.message || 'Could not load reports.'); })
      .catch(() => { if (!cancelled) setError('Could not load reports.'); })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
  }, [nonce]);

  const r = data?.report;
  const stageMax = useMemo(() => (r ? Math.max(...r.stages.map((s) => s.count), 0) : 0), [r]);
  const timeMax = useMemo(() => (r ? Math.max(...r.stageTimes.map((s) => s.avgDays ?? 0), 0) : 0), [r]);
  const leadMax = useMemo(() => (r ? Math.max(...r.leadMonths.map((m) => m.count), 0) : 0), [r]);

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
        <div>
          <h1 className="text-xl sm:text-2xl tracking-tight font-semibold text-stone-900">Reports</h1>
          <p className="text-sm text-stone-500 mt-1">Revenue, pipeline and how fast deals move. Built from projects, stage changes, fees and land leads.</p>
        </div>
        <button onClick={() => { setLoading(true); setNonce((x) => x + 1); }} className="inline-flex items-center gap-1.5 text-xs font-semibold text-stone-600 border border-stone-200 bg-white rounded-lg px-3 py-2 hover:border-stone-300">
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} /> Refresh
        </button>
      </div>

      {error && <p className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2 mb-4">{error}</p>}

      {!r ? (
        loading && <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">{[1, 2, 3, 4, 5, 6, 7, 8].map((i) => <div key={i} className="h-24 bg-stone-200 rounded-xl animate-pulse" />)}</div>
      ) : (
        <div className="space-y-5">
          {/* The four weekly numbers */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="Sites live (rent started)" value={String(r.kpis.sitesLive)} sub={r.kpis.rentUnderManagement ? `${inr(r.kpis.rentUnderManagement)}/mo rent flowing` : undefined} tone={r.kpis.sitesLive ? 'green' : undefined} />
            <Kpi label="Deals in progress" value={String(r.kpis.dealsInProgress)} sub={r.kpis.winRate != null ? `${r.kpis.winRate}% win rate · ${r.kpis.dropped} dropped` : undefined} />
            <Kpi label="Avg term sheet → rent" value={days(r.kpis.avgCycleDays)} sub={r.kpis.cycleSamples ? `median ${days(r.kpis.medianCycleDays)} · ${r.kpis.cycleSamples} site${r.kpis.cycleSamples === 1 ? '' : 's'}` : 'needs a site with rent started'} />
            <Kpi label="Collected this FY" value={inr(r.kpis.collectedFY)} sub={r.kpis.collectionRateFY != null ? `${r.kpis.collectionRateFY}% of ${inr(r.kpis.invoicedFY)} invoiced` : 'nothing invoiced yet'} tone={r.kpis.collectedFY ? 'green' : undefined} />
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <Kpi label="This month" value={inr(r.kpis.collectedMonth)} sub={`collected · ${inr(r.kpis.invoicedMonth)} invoiced`} />
            <Kpi label="Invoiced, not yet paid" value={inr(r.kpis.outstanding)} tone={r.kpis.outstanding ? 'amber' : undefined} />
            <Kpi label="Overdue" value={inr(r.kpis.overdue)} sub={r.kpis.overdueCount ? `${r.kpis.overdueCount} fee${r.kpis.overdueCount === 1 ? '' : 's'} past due date` : 'nothing overdue'} tone={r.kpis.overdue ? 'red' : undefined} />
            <Kpi label="Expected (not invoiced)" value={inr(r.kpis.expected)} sub="fees agreed, still to bill" />
          </div>

          <RevenueChart months={r.months} />

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
            <div className={`${card} p-5`}>
              <div className="text-sm font-semibold text-stone-900 mb-3">Pipeline by stage</div>
              <ul className="space-y-2.5">
                {r.stages.map((s) => (
                  <li key={s.stage} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3">
                    <span className="text-xs text-stone-700 truncate">{s.label}</span>
                    <HBar value={s.count} max={stageMax} color={s.stage === 'rent_started' ? '#059669' : C_COLLECTED} />
                    <span className="text-xs tabular-nums text-stone-900 w-24 text-right">{s.count}{s.pendingFees ? <span className="text-stone-400"> · {shortInr(s.pendingFees)}</span> : ''}</span>
                  </li>
                ))}
              </ul>
              <p className="text-[11px] text-stone-400 mt-3">Count of projects · fees still to collect from them.</p>
            </div>

            <div className={`${card} p-5`}>
              <div className="text-sm font-semibold text-stone-900 mb-3">Average days in each stage</div>
              {r.stageTimes.every((s) => s.avgDays == null) ? (
                <p className="text-sm text-stone-400">Shows once projects have moved through stages. Every stage change you make on a project is timed.</p>
              ) : (
                <ul className="space-y-2.5">
                  {r.stageTimes.map((s) => (
                    <li key={s.stage} className="grid grid-cols-[8.5rem_1fr_auto] items-center gap-3">
                      <span className="text-xs text-stone-700 truncate">{s.label}</span>
                      <HBar value={s.avgDays ?? 0} max={timeMax} color={C_INVOICED} />
                      <span className="text-xs tabular-nums text-stone-900 w-16 text-right">{s.avgDays == null ? '—' : `${s.avgDays}d`}</span>
                    </li>
                  ))}
                </ul>
              )}
              {r.stuck.length > 0 && (
                <div className="mt-4 pt-3 border-t border-stone-100">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-amber-800 mb-2"><AlertTriangle className="w-3.5 h-3.5" /> Stuck more than 2 weeks</div>
                  <ul className="space-y-1">
                    {r.stuck.map((s) => (
                      <li key={s.id} className="flex justify-between gap-3 text-xs">
                        <Link href={`/internal/projects/${s.id}`} className="text-stone-800 hover:text-orange-600 truncate">{s.name}</Link>
                        <span className="text-stone-500 flex-shrink-0">{stageLabel(s.stage)} · {s.days}d</span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
            <SplitTable title="Revenue by brand" rows={r.byBrand} />
            <SplitTable title="Revenue by fee type" rows={r.byType} labelOf={feeTypeLabel} />
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 [&>*]:min-w-0">
            <div className={`${card} p-5`}>
              <div className="text-sm font-semibold text-stone-900 mb-3">Overdue fees</div>
              {r.overdueList.length === 0 ? <p className="text-sm text-stone-400">Nothing overdue.</p> : (
                <ul className="divide-y divide-stone-100">
                  {r.overdueList.map((f, i) => (
                    <li key={i} className="flex justify-between gap-3 py-2 text-sm">
                      <Link href={`/internal/projects/${f.project_id}`} className="min-w-0">
                        <div className="text-stone-900 truncate hover:text-orange-600">{data!.names[f.project_id] || `Project ${f.project_id}`}</div>
                        <div className="text-[11px] text-stone-500">{feeTypeLabel(f.fee_type)} · due {new Date(f.due_date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' })}</div>
                      </Link>
                      <span className="tabular-nums font-semibold text-red-700 flex-shrink-0">{inr(f.amount)}</span>
                    </li>
                  ))}
                </ul>
              )}
              <Link href="/internal/fees" className="inline-block text-xs font-semibold text-orange-600 hover:underline mt-3">All fees →</Link>
            </div>

            <div className={`${card} p-5`}>
              <div className="text-sm font-semibold text-stone-900 mb-1">Land leads</div>
              <div className="text-xs text-stone-500 mb-3">{r.totalLeads} total · last 6 months</div>
              <div className="flex items-end gap-2 h-20 mb-4" role="img" aria-label="Land leads per month">
                {r.leadMonths.map((m) => (
                  <div key={m.key} className="flex-1 flex flex-col items-center gap-1 min-w-0" title={`${m.label}: ${m.count}`}>
                    <span className="text-[10px] tabular-nums text-stone-700">{m.count || ''}</span>
                    <div className="w-full max-w-8 rounded-t" style={{ height: `${leadMax ? Math.max(m.count ? 4 : 0, (m.count / leadMax) * 48) : 0}px`, background: C_COLLECTED }} />
                    <span className="text-[10px] text-stone-500">{m.label.split(' ')[0]}</span>
                  </div>
                ))}
              </div>
              {r.leadSources.length > 0 && (
                <table className="w-full text-xs">
                  <thead className="text-[10px] text-stone-500 uppercase tracking-wide"><tr><th className="text-left font-semibold py-1">Source</th><th className="text-right font-semibold py-1">Leads</th><th className="text-right font-semibold py-1">Became projects</th></tr></thead>
                  <tbody className="divide-y divide-stone-100">
                    {r.leadSources.map((s) => (
                      <tr key={s.source}><td className="py-1.5 text-stone-800 capitalize">{s.source}</td><td className="py-1.5 text-right tabular-nums">{s.leads}</td><td className="py-1.5 text-right tabular-nums">{s.projects}{s.leads ? <span className="text-stone-400"> ({Math.round((s.projects / s.leads) * 100)}%)</span> : ''}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </div>

          <p className="text-[11px] text-stone-400">Term sheet → rent counts from the first time a project reached the term sheet stage (or its creation date for older projects) to when rent started. Revenue uses each fee&apos;s invoiced and received dates; written-off fees are left out.</p>
        </div>
      )}
    </div>
  );
}
