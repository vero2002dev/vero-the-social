import { getTranslator,getLocale } from '@/lib/i18n/server';
import Link from 'next/link';
import LiveQueue from '@/components/LiveQueue';
import { Radio, SlidersHorizontal, Crown, ShieldCheck, ChevronRight } from 'lucide-react';
import { VeroPageHeader, VeroAvatar } from '@/components/VeroSurface';
import { createClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { redirect } from 'next/navigation';

export default async function LivePage() {
  const t=await getTranslator();
  const db = await createClient();
  const {data:{user}} = await db.auth.getUser();
  if (!user) redirect('/auth/login');
  const connected = usesConnectedSchema();
  const { data: isAdmin } = await db.rpc("is_admin");
  async function rooms() {
    if (connected) {
      const {data,error} = await db.rpc('vero_connections');
      if (error) return null;
      return data.filter(p => p.room_id).map(p => ({href: '/app/connect/'+p.room_id, name:p.name, avatar:p.avatar}));
    }
    const mine = await db.from('connection_members').select('connection_id').eq('profile_id',user!.id);
    if (mine.error) return null;
    if (!mine.data.length) return [];
    const peers = await db.from('connection_members').select('connection_id,profile:profiles(display_name,couple_name,avatar_url)')
      .in('connection_id',mine.data.map(m=>m.connection_id)).neq('profile_id',user!.id);
    if (peers.error) return null;
    return peers.data.map(p=>({href: '/app/chats/'+p.connection_id, name:p.profile?.couple_name || p.profile?.display_name || t("Perfil VERO"), avatar:p.profile?.avatar_url}));
  }
  const people = await rooms();
  return <main className="vero-panel vero-live-page">
    <VeroPageHeader title="Live" action={<Link className="vero-icon-button" href="/app/filters" aria-label={t("Ajustar filtros do Live")}><SlidersHorizontal size={21}/></Link>}/>
    <LiveQueue/>
    <div className="vero-quick-links">
      <Link href="/app/filters"><SlidersHorizontal size={20}/><span>{t("Filtros")}</span><ChevronRight size={16}/></Link>
      <Link href="/app/premium"><Crown size={20}/><span>{t("Ver plano e limite diário")}</span><ChevronRight size={16}/></Link>
    </div>
    <section className="vero-section">
      <h2>{t("Conversas existentes")}</h2>
      {people === null ? <p role="alert">{t("Não foi possível carregar as conversas.")}</p> : people.length ? <div className="vero-list">{people.map(p=><Link className="vero-list-row" href={p.href} key={p.href}><VeroAvatar src={p.avatar} name={p.name}/><strong>{p.name}</strong><ChevronRight size={18}/></Link>)}</div> :
      <div className="vero-inline-empty"><p>{t("As videochamadas ficam disponíveis quando uma ligação é aceite.")}</p><Link href={connected?'/app/connect':'/app/explore'} className="vero-text-action">{t("Abrir Discover")} <ChevronRight size={16}/></Link></div>}
    </section>
    {isAdmin === true && <Link className="vero-admin-link" href="/admin/verify"><ShieldCheck size={16}/>{t("Painel de administração")}</Link>}
  </main>;
}
