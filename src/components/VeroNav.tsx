'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Radio, Compass, SlidersHorizontal, MessageCircleHeart, CircleUserRound } from 'lucide-react';

export default function VeroNav({ connected }: { connected: boolean }) {
  const path = usePathname();
  const view = useSearchParams().get('view') ?? 'discover';
  const tabs = [
    { label:'Live', icon:Radio, href:'/app/live', active:path.startsWith('/app/live') },
    { label:'Discover', icon:Compass, href:connected ? '/app/connect' : '/app/explore',
      active:connected ? path === '/app/connect' && view === 'discover' : path === '/app/explore' },
    { label:'Filtros', icon:SlidersHorizontal, href:connected ? '/app/connect?view=filters' : '/app/profile/discovery',
      active:connected ? path === '/app/connect' && view === 'filters' : path === '/app/profile/discovery' },
    { label:'Matches', icon:MessageCircleHeart, href:connected ? '/app/connect?view=matches' : '/app/chats',
      active:path.startsWith('/app/chats') || path === '/app/likes' || path.startsWith('/app/connect/') || (path === '/app/connect' && view === 'matches') },
    { label:'Perfil', icon:CircleUserRound, href:connected ? '/app/connect?view=profile' : '/app/profile',
      active:connected ? path === '/app/connect' && view === 'profile' : path.startsWith('/app/profile') && path !== '/app/profile/discovery' },
  ];
  return <nav className="vero-nav" aria-label="Navegação principal">
    <Link className="vero-brand" href="/app/live"><img alt="" src="/vero.svg"/>vero</Link>
    {tabs.map(({label,href,active,icon:Icon}) => <Link key={label} href={href} data-tab={label} aria-current={active?'page':undefined}>
      <Icon aria-hidden="true"/><span>{label}</span></Link>)}
  </nav>;
}
