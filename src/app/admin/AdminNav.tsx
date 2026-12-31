'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { LayoutDashboard, ShieldCheck, Flag } from 'lucide-react';

export default function AdminNav(){
  const path=usePathname();
  return <nav className="va-nav" aria-label="Administração">
    {[{href:'/admin',label:'Visão geral',icon:LayoutDashboard},{href:'/admin/verify',label:'Verificações',icon:ShieldCheck},{href:'/admin/reports',label:'Denúncias',icon:Flag}].map(({href,label,icon:Icon})=><Link key={href} href={href} aria-current={path===href?'page':undefined}><Icon size={19}/>{label}</Link>)}
  </nav>;
}
