import Link from 'next/link';
import { requireAdmin } from '@/lib/supabase/admin-user';
import AdminNav from './AdminNav';
import './admin.css';

export const dynamic='force-dynamic';
export const metadata={title:'VERO | Administração',robots:{index:false,follow:false}};

export default async function AdminLayout({children}:{children:React.ReactNode}){
  await requireAdmin();
  return <div className="va-shell">
    <aside className="va-sidebar">
      <Link href="/admin" className="va-brand"><img src="/vero.svg" alt=""/>vero<span>Admin</span></Link>
      <AdminNav/>
      <Link className="va-return" href="/app/connect?view=profile">Voltar à VERO ↗</Link>
      {process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL==='staging'&&<small className="va-environment">Ambiente de testes</small>}
    </aside>
    <main className="va-content">{children}</main>
  </div>;
}
