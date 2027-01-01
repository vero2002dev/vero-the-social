import { getLocale, getTranslator } from '@/lib/i18n/server';
import { createClient } from '@/lib/supabase/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { Radio, ShieldCheck, Crown, Check, ChevronLeft } from 'lucide-react';
import Link from 'next/link';
import { VeroPageHeader } from '@/components/VeroSurface';
import { redirect } from 'next/navigation';

export default async function PremiumPage() {
  const [t, locale, db] = await Promise.all([getTranslator(), getLocale(), createClient()]);
  const { data: { user } } = await db.auth.getUser();
  if (!user) redirect('/auth/login');
  const { data: status, error } = await db.rpc('vero_plan_status');
  const price = new Intl.NumberFormat(locale, { style:'currency',currency:'EUR' }).format(9.99);
  const reset = status ? new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeStyle:'short',timeZone:'UTC'}).format(new Date(status.reset_at)) : null;
  return <main className="vero-panel vero-premium">
    <VeroPageHeader title="VERO Premium" action={<Link className="vero-icon-button" href={usesConnectedSchema()?'/app/connect?view=profile':'/app/profile'} aria-label={t('O meu perfil')}><ChevronLeft size={22}/></Link>}/>
    <div className="vero-premium-hero"><Crown size={42} strokeWidth={1.5}/><h2>{t("Encontros Live ilimitados")}</h2></div>
    {error || !status ? <p role="alert">{t('Não foi possível consultar o teu plano.')}</p> :
      <section className="vero-filter-group">
        <h2>{t('O teu plano')}: {status.plan === 'premium' ? 'Premium' : 'Free'}</h2>
        {status.plan === "premium" ? <strong className="text-2xl">{t("Encontros Live ilimitados")}</strong> : <>
        <p><Radio size={16} className="inline"/> {t('Encontros Live disponíveis hoje')}</p>
        <strong className="text-3xl">{status.remaining} <span className="text-sm text-neutral-400">/ {status.limit}</span></strong>
        <progress className="w-full accent-lime-300" value={status.remaining ?? 0} max={status.limit ?? 50} aria-label={t('Encontros Live disponíveis hoje')}/>
        <p className="vero-filter-note">{t('Renovação do limite')}: {reset} UTC</p></>}
        {status.active_until && <p>{t('Premium ativo até')}: {new Intl.DateTimeFormat(locale,{dateStyle:'medium',timeZone:'UTC'}).format(new Date(status.active_until))} UTC</p>}
      </section>}
    <section className="vero-filter-group">
      <h2>Free</h2><strong className="text-2xl">0 €</strong><p><Check className="inline" size={16}/> 50 {t('encontros Live por dia')}</p>
    </section>
    <section className="vero-filter-group vero-premium-plan">
      <h2><Crown className="inline" size={18}/> Premium</h2><strong className="text-2xl">{price} <span className="text-sm font-normal">/ {t('mês')}</span></strong>
      <p><Check className="inline" size={16}/> {t('Encontros Live ilimitados')}</p>
      <p className="vero-filter-note">{t('Preço previsto. Subscrições pagas ainda não estão disponíveis.')}</p>
    </section>
    <section className="vero-filter-group"><h2><ShieldCheck className="inline" size={18}/> {t('Incluído em ambos os planos')}</h2>
      <p>{t('Verificação, filtros, matches, chat, videochamadas privadas e ferramentas de segurança.')}</p>
      <p className="vero-filter-note">{t('Cada novo convite Live conta como um encontro para ambas as pessoas. Procurar, aceitar e conversar em privado não consomem encontros adicionais.')}</p>
    </section>
    <Link className="vero-link" href="/app/live">{t('Voltar ao Live')}</Link>
  </main>;
}
