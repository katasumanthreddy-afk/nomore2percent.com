import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { requireInternalMember } from '@/lib/require-internal-member';
import ReportsClient from './ReportsClient';

export const metadata: Metadata = { title: 'Reports' };

export default async function ReportsPage() {
  const member = await requireInternalMember('/internal/reports');
  if (member.role !== 'owner') redirect('/internal');
  return <ReportsClient />;
}
