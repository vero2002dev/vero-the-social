'use client';

import { useT } from '@/components/LocaleProvider';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Radio, Compass, MessageCircle, MessageCircleHeart, CircleUserRound } from 'lucide-react';

export default function VeroNav({ connected }: { connected: boolean }) {
  const t=useT();
  const path = usePathname();
  const view = useSearchParams().get('view') ??  'discover';
  const tabs = [
    { label: 'Live', icon:Radio, href: '/app/live', active:path.startsWith('/app/live') },
    { label: 'Discover', icon:Compass, href:connected ?  '/app/connect' :  '/app/explore',
      active:connected ? path === '/app/connect' && view === 'discover' : path === '/app/explore' },
    { label: 'Matches', icon:MessageCircleHeart, href:connected ?  '/app/connect?view=matches' :  '/app/likes',
      active:path === '/app/likes' || (path === '/app/connect' && view === 'matches') },
    { label: 'Chat', icon:MessageCircle, href:connected ? '/app/connect?view=chat' : '/app/chats',
      active:path.startsWith('/app/chats') || path.startsWith('/app/connect/') || (path === '/app/connect' && view === 'chat') },
    { label: "Perfil", icon:CircleUserRound, href:connected ?  '/app/connect?view=profile' :  '/app/profile',
      active:path === '/app/filters' || path === '/app/premium' || (connected ? path === '/app/connect' && view === 'profile' : path.startsWith('/app/profile') && path !== '/app/profile/discovery') },
  ];
  return <nav className="vero-nav" aria-label={t("Navegação principal")}>
    <Link className="vero-brand" href="/app/live"><img alt="" src="/vero.svg"/>vero</Link>
    {tabs.map(({label,href,active,icon:Icon}) => <Link key={label} href={href} data-tab={label} aria-current={active? 'page':undefined}>
      <Icon aria-hidden="true"/><span>{t(label)}</span></Link>)}
  </nav>;
}
