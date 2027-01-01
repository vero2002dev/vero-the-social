import { Suspense } from 'react';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import VeroNav from '@/components/VeroNav';
import './vero.css';

export default function AppLayout({children}: {children:React.ReactNode}) {
  return <div className="vero-shell">
    <Suspense><VeroNav connected={usesConnectedSchema()}/></Suspense>
    <div className="vero-stage"><div className="vero-screen">{children}</div></div>
  </div>;
}
