import type { Metadata } from 'next';
import { assertAdminHost } from '@/lib/admin';
import './admin.css';

export const metadata: Metadata = { title: 'Admin', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await assertAdminHost();
  return <div className="adm">{children}</div>;
}
