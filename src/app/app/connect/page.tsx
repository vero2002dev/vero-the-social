import LanguagePicker from '@/components/LanguagePicker';
import { getTranslator,getLocale } from '@/lib/i18n/server';
import DiscoverMedia from '@/components/DiscoverMedia';
import DiscoverDeck from '@/components/DiscoverDeck';
import ProfileVideo from "@/components/ProfileVideo";
import { connectUser } from '@/lib/supabase/connect-user';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { VeroPageHeader, VeroEmpty, VeroAvatar, VeroSetting } from '@/components/VeroSurface';
import { Compass, MessageCircleHeart, ChevronRight, Crown, SlidersHorizontal, ShieldCheck, LogOut, Heart, Video, MessageCircle } from 'lucide-react';
import ContextFilters from '../filters/ContextFilters';
import { changeConnection, signOutConnect } from './actions';

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ result?: string; view?: string }> }) {
  const t=await getTranslator();
  const { db, user } = await connectUser();
  const [results, profile, params, admin] = await Promise.all([
    db.rpc('vero_connections'),
    db.from('profiles').select('vero_discoverable,display_name,avatar_url').eq('id', user.id).single(),
    searchParams,
    db.rpc("is_admin"),
  ]);

  const view = params.view ||  'discover';
  const people = results.data || [];
  const candidates = people.filter(p => !p.match_status);
  const notice = (params.result === 'error' || results.error || profile.error) &&
    <p role="alert">{t("Não foi possível carregar ou atualizar o perfil.")}</p>;
  if (view === 'profile') return <main className="vero-panel vero-profile-page">
    <VeroPageHeader title={t("O meu perfil")}/>{notice}
    <section className="vero-profile-hero">
      <VeroAvatar large src={profile.data?.avatar_url} name={profile.data?.display_name}/>
      <h2>{profile.data?.display_name || t("Perfil VERO")}</h2>
      {admin.data === true && process.env.NEXT_PUBLIC_VERO_DEPLOY_CHANNEL === "staging" && <span className="vero-test-label"><ShieldCheck size={14}/>{t("Conta administrativa · ambiente de testes")}</span>}
    </section>
    <ProfileVideo uid={user.id} edit/>
    <div className="vero-settings">
      <VeroSetting href="/app/filters" icon={<SlidersHorizontal size={20}/>}>{t("Perfil de descoberta")}</VeroSetting>
      <VeroSetting href="/app/premium" icon={<Crown size={20}/>}>VERO Premium</VeroSetting>
      {admin.data === true && <VeroSetting href="/admin/verify" icon={<ShieldCheck size={20}/>}>{t("Painel de administração")}</VeroSetting>}
      <div className="vero-language-row"><LanguagePicker/></div>
      <form action={signOutConnect}><button className="vero-setting vero-logout"><LogOut size={20}/><span>{t("Sair da conta")}</span><ChevronRight size={16}/></button></form>
    </div>
  </main>;
  if (view === 'filters') redirect('/app/filters');
  if (view === 'chat') return <main className="vero-panel vero-chat-list">
    <VeroPageHeader title="Chat"/>{notice}
    {!people.some(p=>p.room_id) ? <VeroEmpty icon={<MessageCircle size={38}/>} title={t("Ainda não tens conversas.")} description={t("Quando há uma ligação aceite, a conversa fica aqui.")} href="/app/connect?view=matches" action={t("Ver matches")}/> :
    <div className="vero-list">{people.filter(p=>p.room_id).map(p=><Link className="vero-list-row" href={'/app/connect/'+p.room_id} key={p.person_id}><VeroAvatar src={p.avatar} name={p.name}/><div><h2>{p.name}</h2><p>{t("Abrir conversa")}</p></div><ChevronRight size={18}/></Link>)}</div>}
  </main>;
  if (view === 'matches') return <main className="vero-panel vero-matches-page">
    <VeroPageHeader title="Matches"/>{notice}
    {!people.some(p=>p.match_status) ? <VeroEmpty icon={<MessageCircleHeart size={38}/>} title={t("Ainda não tens ligações ou pedidos.")} description={t("Os pedidos e as ligações aceites aparecem aqui.")} href="/app/live" action={t("Ir para o Live")}/> :
    <div className="vero-list">{people.filter(p=>p.match_status).map(p=><article key={p.person_id} className="vero-match-item">
      {p.room_id ? <Link className="vero-list-row" href={'/app/connect/'+p.room_id}><VeroAvatar src={p.avatar} name={p.name}/><div><h2>{p.name}</h2><p>{t("Abrir conversa")}</p></div><ChevronRight size={18}/></Link> :
      <div className="vero-pending-match"><VeroAvatar src={p.avatar} name={p.name}/><div><h2>{p.name}</h2>{p.requested_by_me ? <p>{t("Pedido enviado")}</p> :
      <form className="vero-match-actions" action={changeConnection}><input type="hidden" name="target" value={p.person_id}/><button className="vero-button vero-button-primary" name="action" value="accept">{t("Aceitar")}</button><button className="vero-button vero-button-secondary" name="action" value="reject">{t("Recusar")}</button></form>}</div></div>}
    </article>)}</div>}
  </main>;
  if (!candidates.length) return <main className="vero-panel vero-discover-empty">
    <VeroPageHeader title="Discover" action={<ContextFilters/>}/>{notice}
    <section className="vero-empty"><div className="vero-empty-icon"><Compass size={40}/></div><h2>{t("Ainda não há perfis disponíveis.")}</h2><p>{t("Não há perfis disponíveis com os teus filtros.")}</p></section>
  </main>;
  return <>{notice}<DiscoverDeck action={<ContextFilters/>}>{candidates.map(p=><div key={p.person_id}>
    <DiscoverMedia uid={p.person_id} avatar={p.avatar}/>
    <div className="vero-card-copy"><h2>{p.name}</h2><p>{p.profile_kind==='couple'? t("Casal"): t("Individual")}</p>
      <form action={changeConnection}><input type="hidden" name="target" value={p.person_id}/>
      <button className="vero-discover-request" name="action" value="request"><Heart size={19}/>{t("Pedir ligação")}</button></form></div></div>)}</DiscoverDeck></>;
}
