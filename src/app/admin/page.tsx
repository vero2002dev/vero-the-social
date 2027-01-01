import Link from 'next/link';
import { Users, ShieldCheck, Flag, UserCheck, UserX, Heart, Crown, ClipboardCheck } from 'lucide-react';
import { requireAdmin } from '@/lib/supabase/admin-user';
import { createServiceClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';

export default async function AdminPage(){
  const {db,user}=await requireAdmin();
  const connected=usesConnectedSchema();
  const legacy=async()=>{
    const [profiles,verification,reports]=await Promise.all([
      db.from('profiles').select('id',{count:'exact',head:true}),
      db.from('verification_requests').select('id',{count:'exact',head:true}).eq('status','pending'),
      db.from('reports').select('id',{count:'exact',head:true}).is('resolved_at',null)
    ]);
    if(profiles.error||verification.error||reports.error)return {data:null,error:true};
    return {data:{profiles:profiles.count,verification_pending:verification.count,reports_pending:reports.count},error:false};
  };
  const result=connected?await createServiceClient().rpc('vero_admin_overview',{p_actor:user.id}):await legacy();
  if(result.error||!result.data)return <section className="va-page"><h1>Visão geral</h1><p role="alert" className="va-alert">Não foi possível carregar os indicadores. Tenta novamente.</p></section>;
  const stats=result.data as Record<string,number|null>;
  const metrics=[
    {label:'Perfis registados',key:'profiles',icon:Users},
    {label:'Identidade aprovada',key:'verified',icon:UserCheck},
    {label:'Verificações pendentes',key:'verification_pending',icon:ShieldCheck,href:'/admin/verify',attention:true},
    {label:'Denúncias por rever',key:'reports_pending',icon:Flag,href:'/admin/reports',attention:true},
    {label:'Denúncias revistas',key:'reports_reviewed',icon:ClipboardCheck,href:'/admin/reports?view=reviewed'},
    {label:'Contas suspensas',key:'suspended',icon:UserX},
    {label:'Matches ativos',key:'matches_active',icon:Heart},
    {label:'Premium ativo',key:'premium_active',icon:Crown},
  ].filter(m=>m.key in stats);
  const number=new Intl.NumberFormat('pt-PT');
  return <section className="va-page">
    <header className="va-heading"><div><h1>Visão geral</h1><p>Indicadores atuais da VERO</p></div><a href="/admin" className="va-secondary">Atualizar</a></header>
    <div className="va-metrics">{metrics.map(({label,key,icon:Icon,href,attention})=>{
      const value=stats[key],content=<><div className="va-metric-label"><Icon size={20}/>{label}</div><strong className={attention&&value&&value>0?'va-attention':''}>{typeof value==='number'?number.format(value):'—'}</strong>{href&&<span className="va-metric-link">Consultar →</span>}</>;
      return href?<Link key={key} href={href} className="va-metric">{content}</Link>:<article key={key} className="va-metric">{content}</article>;
    })}</div>
    <p className="va-note">Os números representam registos da base de dados, não utilizadores online nem receitas. A conta de teste do fundador não é contabilizada como identidade aprovada.</p>
  </section>;
}
