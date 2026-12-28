import DiscoverMedia from '@/components/DiscoverMedia';
import DiscoverDeck from '@/components/DiscoverDeck';
import ProfileVideo from "@/components/ProfileVideo";
import { connectUser } from '@/lib/supabase/connect-user';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { changeConnection, signOutConnect } from './actions';

export default async function ConnectPage({ searchParams }: { searchParams: Promise<{ result?: string; view?: string }> }) {
  const { db, user } = await connectUser();
  const [results, profile, params] = await Promise.all([
    db.rpc('vero_connections'),
    db.from('profiles').select('vero_discoverable,display_name,avatar_url').eq('id', user.id).single(),
    searchParams,
  ]);

  const view = params.view || 'discover';
  const people = results.data || [];
  const candidates = people.filter(p => !p.match_status);
  const notice = (params.result === 'error' || results.error || profile.error) &&
    <p role="alert">Não foi possível carregar ou atualizar o perfil.</p>;
  if (view === 'profile') return <main className="vero-panel"><h1>O meu perfil</h1>{notice}
    <div className="vero-person">{profile.data?.avatar_url && <img alt="" src={profile.data.avatar_url}/>}<h2>{profile.data?.display_name || 'Perfil VERO'}</h2></div>
    <ProfileVideo uid={user.id} edit/><form action={signOutConnect}><button className="vero-link">Sair da conta</button></form></main>;
  if (view === 'filters') redirect('/app/filters');
  if (view === 'matches') return <main className="vero-panel"><h1>Matches</h1>{notice}
    {!people.some(p=>p.match_status) && <p>Ainda não tens ligações ou pedidos.</p>}
    {people.filter(p=>p.match_status).map(p=><article key={p.person_id} className="py-3">
      <h2>{p.name}</h2>{p.room_id ? <Link className="vero-link" href={'/app/connect/'+p.room_id}>Abrir conversa</Link> :
        p.requested_by_me ? <p>Pedido enviado</p> : <form className="flex gap-4" action={changeConnection}>
          <input type="hidden" name="target" value={p.person_id}/><button name="action" value="accept">Aceitar</button><button name="action" value="reject">Recusar</button></form>}
    </article>)}</main>;
  if (!candidates.length) return <main className="vero-panel"><h1>Discover</h1>{notice}
    <p>Não há perfis disponíveis com os teus filtros.</p>
    <Link className="vero-link" href="/app/filters">Ajustar filtros</Link></main>;
  return <>{notice}<DiscoverDeck>{candidates.map(p=><div key={p.person_id}>
    <DiscoverMedia uid={p.person_id} avatar={p.avatar}/>
    <div className="vero-card-copy"><h2>{p.name}</h2><p>{p.profile_kind==='couple'?'Casal':'Individual'}</p>
      <form action={changeConnection}><input type="hidden" name="target" value={p.person_id}/>
      <button className="vero-link" name="action" value="request">Pedir ligação</button></form></div></div>)}</DiscoverDeck></>;
}
