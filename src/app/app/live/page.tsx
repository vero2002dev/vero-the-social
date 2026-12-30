import { getTranslator,getLocale } from '@/lib/i18n/server';
import Link from 'next/link';
import LiveQueue from '@/components/LiveQueue';
import { Radio } from 'lucide-react';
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
  return <main className="vero-panel"><Radio color="#d2ff54"/><h1>Live</h1>
    {isAdmin === true && <Link className="vero-link" href="/admin/verify">Painel de administração</Link>}
    {isAdmin === true && process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === "staging" && <p className="text-sm text-neutral-300">Conta administrativa · ambiente de testes</p>}
    <LiveQueue/>
    <Link className="vero-link" href="/app/premium">{t("Ver plano e limite diário")}</Link>
    <Link className="vero-link" href="/app/filters">{t("Ajustar filtros do Live")}</Link>
    <h2 className="mb-2">{t("Conversas existentes")}</h2>
    <p>{people === null ? t("Não foi possível carregar as conversas.") : people.length ? t("Escolhe uma conversa para fazer uma videochamada.") : t("As videochamadas ficam disponíveis quando uma ligação é aceite.")}</p>
    {people?.map(p=><Link className="vero-person" href={p.href} key={p.href}>{p.avatar && <img alt="" src={p.avatar}/>}<strong>{p.name}</strong></Link>)}
    {!people?.length && <Link className="vero-link" href={connected? '/app/connect': '/app/explore'}>{t("Abrir Discover")}</Link>}
  </main>;
}
