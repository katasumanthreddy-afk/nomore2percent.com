import { NextResponse } from 'next/server';
import { supabaseInternalAdmin } from '@/lib/supabase-internal-admin';
import { getRequestingTeamMember } from '@/lib/get-internal-team-member';
import { buildReport, type RProject } from '@/lib/reports';

/* eslint-disable @typescript-eslint/no-explicit-any */
const one = (v: any) => (Array.isArray(v) ? v[0] : v) ?? null;

// GET /api/internal/reports — revenue & pipeline report (owner only, as it
// includes fees).
export async function GET() {
  const member = await getRequestingTeamMember();
  if (!member || member.status !== 'active' || member.role !== 'owner') {
    return NextResponse.json({ success: false, message: 'Only an owner can see reports' }, { status: 403 });
  }

  const [projectsRes, notesRes, feesRes, leadsRes] = await Promise.all([
    supabaseInternalAdmin.from('projects').select('id, name, stage, created_at, stage_changed_at, rent_per_sqft, builtup_sqft, land_lead_id, brands(name)'),
    supabaseInternalAdmin.from('activity_notes').select('project_id, note, created_at').not('project_id', 'is', null).like('note', 'Stage:%'),
    supabaseInternalAdmin.from('project_fees').select('project_id, fee_type, amount, status, invoiced_at, received_at, received_amount, due_date, created_at'),
    supabaseInternalAdmin.from('land_leads').select('id, created_at, utm_source, status'),
  ]);
  if (projectsRes.error) return NextResponse.json({ success: false, message: projectsRes.error.message }, { status: 500 });

  const projects: RProject[] = (projectsRes.data || []).map((p: any) => ({
    id: p.id, name: p.name, stage: p.stage, created_at: p.created_at, stage_changed_at: p.stage_changed_at,
    rent_per_sqft: p.rent_per_sqft, builtup_sqft: p.builtup_sqft, land_lead_id: p.land_lead_id, brand_name: one(p.brands)?.name ?? null,
  }));

  const report = buildReport({
    projects,
    stageNotes: notesRes.error ? [] : notesRes.data || [],
    fees: feesRes.error ? [] : feesRes.data || [],
    leads: leadsRes.error ? [] : leadsRes.data || [],
  });
  const names = Object.fromEntries(projects.map((p) => [p.id, p.name]));
  return NextResponse.json({ success: true, report, names, generatedAt: new Date().toISOString() });
}
