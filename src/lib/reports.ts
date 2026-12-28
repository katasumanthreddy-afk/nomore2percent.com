// Revenue & pipeline report: pure calculations over projects, stage
// history (from activity notes), fees and land leads. Framework-free so it
// can be tested on its own.

import { PROJECT_STAGES, isOverdue, monthlyRent, stageIndex } from './brands-projects';

export interface RProject {
  id: number; name: string; stage: string; created_at: string; stage_changed_at: string | null;
  brand_name: string | null; rent_per_sqft: number | null; builtup_sqft: number | null; land_lead_id: number | null;
}
export interface RStageNote { project_id: number; note: string; created_at: string }
export interface RFee {
  project_id: number; fee_type: string; amount: number; status: string;
  invoiced_at: string | null; received_at: string | null; received_amount: number | null; due_date: string | null; created_at: string;
}
export interface RLead { id: number; created_at: string; utm_source: string | null; status: string }

const DAY = 86_400_000;
const LABEL_TO_STAGE = new Map<string, string>([...PROJECT_STAGES.map((s) => [s.label, s.value] as [string, string]), ['Dropped', 'dropped']]);
const n = (v: unknown) => Number(v) || 0;
const monthKey = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;

/** "Stage: Term sheet → Construction contract" → { from, to } stage values. */
export function parseStageNote(note: string): { from: string; to: string } | null {
  const m = note.match(/^Stage: (.+?) → (.+?)(?: \(.*\))?$/);
  if (!m) return null;
  const from = LABEL_TO_STAGE.get(m[1].trim()); const to = LABEL_TO_STAGE.get(m[2].trim());
  return from && to ? { from, to } : null;
}

/** When the project first reached each stage (by value). */
export function stageEntryTimes(p: RProject, notes: RStageNote[]): Map<string, number> {
  const events = notes.filter((x) => x.project_id === p.id)
    .map((x) => ({ ...parseStageNote(x.note), at: Date.parse(x.created_at) }))
    .filter((e): e is { from: string; to: string; at: number } => !!e.from && !!e.to && Number.isFinite(e.at))
    .sort((a, b) => a.at - b.at);
  const entered = new Map<string, number>();
  const created = Date.parse(p.created_at);
  entered.set(events[0]?.from ?? p.stage, created);
  for (const e of events) if (!entered.has(e.to)) entered.set(e.to, e.at);
  if (!entered.has(p.stage) && p.stage_changed_at) entered.set(p.stage, Date.parse(p.stage_changed_at));
  return entered;
}

/** First time the project was at term sheet or later ("signed"). */
function signedAt(p: RProject, entered: Map<string, number>) {
  const ts = stageIndex('term_sheet');
  const times = [...entered].filter(([s]) => s !== 'dropped' && stageIndex(s) >= ts).map(([, t]) => t);
  return times.length ? Math.min(...times) : null;
}

const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b); const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2);
};

export function fiscalYearStart(now: Date) {
  return new Date(now.getMonth() >= 3 ? now.getFullYear() : now.getFullYear() - 1, 3, 1);
}

export function buildReport(input: { projects: RProject[]; stageNotes: RStageNote[]; fees: RFee[]; leads: RLead[] }, now = new Date()) {
  const { projects, stageNotes, fees, leads } = input;
  const nowMs = now.getTime();

  // ── Pipeline ────────────────────────────────────────────────
  const live = projects.filter((p) => p.stage === 'rent_started');
  const dropped = projects.filter((p) => p.stage === 'dropped');
  const active = projects.filter((p) => p.stage !== 'rent_started' && p.stage !== 'dropped');

  const feesByProject = new Map<number, RFee[]>();
  for (const f of fees) (feesByProject.get(f.project_id) || feesByProject.set(f.project_id, []).get(f.project_id)!).push(f);
  const pendingFees = (id: number) => (feesByProject.get(id) || []).filter((f) => f.status === 'expected' || f.status === 'invoiced').reduce((s, f) => s + n(f.amount), 0);

  const stages = PROJECT_STAGES.map((s) => {
    const ps = projects.filter((p) => p.stage === s.value);
    return { stage: s.value, label: s.label, short: s.short, count: ps.length, pendingFees: ps.reduce((sum, p) => sum + pendingFees(p.id), 0) };
  });

  // ── Cycle time (signed → rent started) & time per stage ─────
  const cycles: { id: number; name: string; days: number }[] = [];
  const perStage = new Map<string, number[]>();
  const stuck: { id: number; name: string; stage: string; days: number }[] = [];
  for (const p of projects) {
    const entered = stageEntryTimes(p, stageNotes);
    if (p.stage === 'rent_started') {
      const start = signedAt(p, entered) ?? Date.parse(p.created_at);
      const end = entered.get('rent_started') ?? (p.stage_changed_at ? Date.parse(p.stage_changed_at) : nowMs);
      if (end >= start) cycles.push({ id: p.id, name: p.name, days: Math.round((end - start) / DAY) });
    }
    const ordered = [...entered].filter(([s]) => s !== 'dropped').sort((a, b) => a[1] - b[1]);
    for (let i = 0; i < ordered.length - 1; i++) {
      const [s, t] = ordered[i];
      const d = Math.round((ordered[i + 1][1] - t) / DAY);
      if (d >= 0) (perStage.get(s) || perStage.set(s, []).get(s)!).push(d);
    }
    if (p.stage !== 'rent_started' && p.stage !== 'dropped') {
      const since = entered.get(p.stage) ?? Date.parse(p.created_at);
      const d = Math.round((nowMs - since) / DAY);
      if (d > 14) stuck.push({ id: p.id, name: p.name, stage: p.stage, days: d });
    }
  }
  const stageTimes = PROJECT_STAGES.filter((s) => s.value !== 'rent_started').map((s) => {
    const xs = perStage.get(s.value) || [];
    return { stage: s.value, label: s.label, avgDays: xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null, samples: xs.length };
  });

  // ── Revenue ─────────────────────────────────────────────────
  const months: { key: string; label: string; invoiced: number; collected: number }[] = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    months.push({ key: monthKey(d), label: d.toLocaleDateString('en-IN', { month: 'short', year: '2-digit' }), invoiced: 0, collected: 0 });
  }
  const byMonth = new Map(months.map((m) => [m.key, m]));
  const fyStart = fiscalYearStart(now).getTime();
  const monthStart = new Date(now.getFullYear(), now.getMonth(), 1).getTime();
  let collectedFY = 0, invoicedFY = 0, collectedMonth = 0, invoicedMonth = 0, outstanding = 0, expected = 0, overdue = 0, overdueCount = 0;
  const overdueList: { project_id: number; amount: number; due_date: string; fee_type: string }[] = [];

  for (const f of fees) {
    if (f.status === 'written_off') continue;
    const amt = n(f.amount);
    const invAt = f.invoiced_at || (f.status === 'received' ? f.received_at : null);
    if ((f.status === 'invoiced' || f.status === 'received') && invAt) {
      const t = Date.parse(invAt);
      const m = byMonth.get(monthKey(new Date(t)));
      if (m) m.invoiced += amt;
      if (t >= fyStart) invoicedFY += amt;
      if (t >= monthStart) invoicedMonth += amt;
    }
    if (f.status === 'received' && f.received_at) {
      const got = f.received_amount != null ? n(f.received_amount) : amt;
      const t = Date.parse(f.received_at);
      const m = byMonth.get(monthKey(new Date(t)));
      if (m) m.collected += got;
      if (t >= fyStart) collectedFY += got;
      if (t >= monthStart) collectedMonth += got;
    }
    if (f.status === 'invoiced') outstanding += amt;
    if (f.status === 'expected') expected += amt;
    if (isOverdue(f, nowMs)) { overdue += amt; overdueCount++; overdueList.push({ project_id: f.project_id, amount: amt, due_date: f.due_date!, fee_type: f.fee_type }); }
  }
  overdueList.sort((a, b) => a.due_date.localeCompare(b.due_date));

  const brandOf = new Map(projects.map((p) => [p.id, p.brand_name || 'No brand']));
  const byBrand = new Map<string, { collected: number; pending: number }>();
  const byType = new Map<string, { collected: number; pending: number }>();
  for (const f of fees) {
    if (f.status === 'written_off') continue;
    const add = (map: typeof byBrand, k: string) => {
      const row = map.get(k) || map.set(k, { collected: 0, pending: 0 }).get(k)!;
      if (f.status === 'received') row.collected += f.received_amount != null ? n(f.received_amount) : n(f.amount);
      else row.pending += n(f.amount);
    };
    add(byBrand, brandOf.get(f.project_id) || 'No brand');
    add(byType, f.fee_type);
  }
  const sortRows = (m: typeof byBrand) => [...m].map(([key, v]) => ({ key, ...v })).sort((a, b) => b.collected + b.pending - (a.collected + a.pending));

  // ── Leads ───────────────────────────────────────────────────
  const convertedLeadIds = new Set(projects.map((p) => p.land_lead_id).filter((x): x is number => x != null));
  const leadMonths = months.slice(-6).map((m) => ({ key: m.key, label: m.label, count: 0 }));
  const leadByMonth = new Map(leadMonths.map((m) => [m.key, m]));
  const sources = new Map<string, { leads: number; projects: number }>();
  for (const l of leads) {
    const m = leadByMonth.get(monthKey(new Date(Date.parse(l.created_at))));
    if (m) m.count++;
    const src = (l.utm_source || 'direct').toLowerCase();
    const row = sources.get(src) || sources.set(src, { leads: 0, projects: 0 }).get(src)!;
    row.leads++;
    if (convertedLeadIds.has(l.id)) row.projects++;
  }

  return {
    kpis: {
      sitesLive: live.length,
      dealsInProgress: active.length,
      dropped: dropped.length,
      winRate: live.length + dropped.length ? Math.round((live.length / (live.length + dropped.length)) * 100) : null,
      avgCycleDays: cycles.length ? Math.round(cycles.reduce((s, c) => s + c.days, 0) / cycles.length) : null,
      medianCycleDays: median(cycles.map((c) => c.days)),
      cycleSamples: cycles.length,
      invoicedMonth, collectedMonth, invoicedFY, collectedFY,
      collectionRateFY: invoicedFY ? Math.round((collectedFY / invoicedFY) * 100) : null,
      outstanding, expected, overdue, overdueCount,
      rentUnderManagement: live.reduce((s, p) => s + (monthlyRent(p) || 0), 0),
    },
    months, stages, stageTimes,
    stuck: stuck.sort((a, b) => b.days - a.days).slice(0, 8),
    cycles: cycles.sort((a, b) => a.days - b.days),
    overdueList: overdueList.slice(0, 8),
    byBrand: sortRows(byBrand).slice(0, 8),
    byType: sortRows(byType),
    leadMonths,
    leadSources: [...sources].map(([source, v]) => ({ source, ...v })).sort((a, b) => b.leads - a.leads).slice(0, 8),
    totalLeads: leads.length,
  };
}
export type Report = ReturnType<typeof buildReport>;
