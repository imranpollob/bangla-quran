import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import Recorder from '@/components/recorder';
import { suraList } from '@/lib/data/suras';

export const metadata: Metadata = {
  title: 'Recorder',
  robots: { index: false, follow: false }
};

// Local-only tool: only exists while running `npm run dev`.
export default function RecordPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  const suras = suraList.map((s) => ({ id: s.id, name: s.nameBn, count: s.ayahCount }));
  return <Recorder suras={suras} />;
}
