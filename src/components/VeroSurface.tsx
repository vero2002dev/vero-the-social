import Link from 'next/link';
import type { ReactNode } from 'react';
import { ChevronRight, UserRound } from 'lucide-react';

export function VeroPageHeader({title, action}: {title: string; action?: ReactNode}) {
  return <header className="vero-page-header"><div className="vero-page-brand"><img src="/vero.svg" alt="" /><span>vero</span></div><div className="vero-heading"><h1>{title}</h1>{action}</div></header>;
}
export function VeroEmpty({icon, title, description, href, action}: {icon:ReactNode;title:string;description:string;href:string;action:string}) {
  return <section className="vero-empty"><div className="vero-empty-icon">{icon}</div><h2>{title}</h2><p>{description}</p><Link className="vero-button vero-button-primary" href={href}>{action}</Link></section>;
}
export function VeroAvatar({src,name,large=false}: {src?:string|null;name?:string|null;large?:boolean}) {
  return <div className={'vero-avatar'+(large?' vero-avatar-large':'')}>{src?<img src={src} alt={name||''}/>:<UserRound aria-hidden="true" size={large?36:20}/>}</div>;
}
export function VeroSetting({href,icon,children}: {href:string;icon:ReactNode;children:ReactNode}) {
  return <Link className="vero-setting" href={href}>{icon}<span>{children}</span><ChevronRight aria-hidden="true" size={16}/></Link>;
}
