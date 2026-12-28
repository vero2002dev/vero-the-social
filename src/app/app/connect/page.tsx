import DiscoverMedia from '@/components/DiscoverMedia';
import DiscoverDeck from '@/components/DiscoverDeck';
import ProfileVideo from "@/components/ProfileVideo";
import { connectUser } from '@/lib/supabase/connect-user';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { changeConnection, signOutConnect, toggleDiscovery, saveDiscoverKind } from './actions';

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ result?: string; view?: string }> }) {
  const { db, user } = await connectUser();
  const [results, profile, params] = await Promise.all([
    db.rpc('vero_connections'),
    db.from('profiles').select('vero_discoverable,display_name,avatar_url').eq('id', user.id).single(),
    searchParams,
  ]);
  const discoverable = profile.data?.vero_discoverable === true;

  const view = params.view || 'discover';
  const people = results.data || [];
  const savedKind = (await cookies()).get('vero-discover-kind-' + user.id)?.value;
  const kind = savedKind === 'single' || savedKind === 'couple' ? savedKind : 'all';
  const candidates = people.filter(p => !p.match_status && (kind === 'all' || p.profile_kind === kind));
  const notice = (params.result === 'error' || results.error || profile.error) &&
    <p role="alert">Não foi possível carregar ou atualizar o perfil.</p>;
  if (view === 'profile') return <main className="vero-panel"><h1>O meu perfil</h1>{notice}
    <div className="vero-person">{profile.data?.avatar_url && <img alt="" src={profile.data.avatar_url}/>}<h2>{profile.data?.display_name || 'Perfil VERO'}</h2></div>
    <ProfileVideo uid={user.id} edit/><form action={signOutConnect}><button className="vero-link">Sair da conta</button></form></main>;
  if (view === 'filters') return <main className="vero-panel"><h1>Filtros</h1>{notice}
    <form action={saveDiscoverKind} className="vero-filter-form">
      <fieldset><legend>Quero conhecer</legend>
        <div className="vero-filter-options">
          {([['all','Todos'], ['single','Individuais'], ['couple','Casais']] as const).map(([v,label])=>
            <label key={v}><input type="radio" name="kind" value={v} defaultChecked={kind===v}/><span>{label}</span></label>)}
        </div>
      </fieldset>
      <button className="vero-filter-apply" type="submit">Aplicar filtros</button>
    </form>
    <p className="vero-filter-note">Aplica-se ao Discover neste dispositivo. A idade, género e localização ainda não estão disponíveis.</p>
    <h2 className="mt-6">Visibilidade</h2><p>{discoverable ? 'O teu perfil aparece na descoberta.' : 'O teu perfil está oculto na descoberta.'}</p>
    <form action={toggleDiscovery}><button className="vero-link" name="enabled" value={discoverable?'no':'yes'}>{discoverable?'Ocultar perfil':'Mostrar perfil'}</button></form></main>;
  if (view === 'matches') return <main className="vero-panel"><h1>Matches</h1>{notice}
    {!people.some(p=>p.match_status) && <p>Ainda não tens ligações ou pedidos.</p>}
    {people.filter(p=>p.match_status).map(p=><article key={p.person_id} className="py-3">
      <h2>{p.name}</h2>{p.room_id ? <Link className="vero-link" href={'/app/connect/'+p.room_id}>Abrir conversa</Link> :
        p.requested_by_me ? <p>Pedido enviado</p> : <form className="flex gap-4" action={changeConnection}>
          <input type="hidden" name="target" value={p.person_id}/><button name="action" value="accept">Aceitar</button><button name="action" value="reject">Recusar</button></form>}
    </article>)}</main>;
  if (!candidates.length) return <main className="vero-panel"><h1>Discover</h1>{notice}
    <p>Não há perfis disponíveis {kind !== 'all' ? 'com estes filtros' : 'neste momento'}.</p>
    <Link className="vero-link" href="/app/connect?view=filters">Ajustar filtros</Link></main>;
  return <>{notice}<DiscoverDeck>{candidates.map(p=><div key={p.person_id}>
    <DiscoverMedia uid={p.person_id} avatar={p.avatar}/>
    <div className="vero-card-copy"><h2>{p.name}</h2><p>{p.profile_kind==='couple'?'Casal':'Individual'}</p>
      <form action={changeConnection}><input type="hidden" name="target" value={p.person_id}/>
      <button className="vero-link" name="action" value="request">Pedir ligação</button></form></div></div>)}</DiscoverDeck></>;
}
