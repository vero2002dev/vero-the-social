import { getTranslator,getLocale } from '@/lib/i18n/server';
import VideoCall from "@/components/VideoCall";
import { connectUser } from '@/lib/supabase/connect-user';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { changeRoom } from '../actions';

export default async function RoomPage({
  params, searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  const t=await getTranslator();
  const { db } = await connectUser();
  const [{ id }, { result }] = await Promise.all([params, searchParams]);
  if (!/^[1-9]\d{0,18}$/.test(id) || BigInt(id) > BigInt('9223372036854775807')) notFound();
  const { data: room, error } = await db.rpc('vero_room', { p_room: id });
  if (error || !room) notFound();

  return (
    <main className="flex flex-1 flex-col gap-4 overflow-y-auto p-5 text-white">
      <Link href="/app/connect" className="underline">{t("Voltar às ligações")}</Link>
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-xl font-bold">{room.name}</h1>
        <a href={`/app/connect/${id}`} className="underline">{t("Atualizar")}</a>
      </div>
      {result === 'error' && <p role="alert">{t("Não foi possível concluir a operação.")}</p>}
      <VideoCall room={id} />
      {room.messages.length === 0 && <p>{t("A conversa está aberta.")}</p>}
      <ul className="space-y-2">
        {room.messages.map(message => (
          <li key={message.id} className={`w-fit max-w-[85%] whitespace-pre-wrap break-words rounded-lg p-2 ${message.mine ?  'ml-auto bg-slate-700' :  'bg-slate-900'}`}>
            {message.body}
          </li>
        ))}
      </ul>
      <form action={changeRoom} className="space-y-2">
        <input type="hidden" name="room" value={id} />
        <label className="block" htmlFor="message">{t("Mensagem")}</label>
        <textarea id="message" name="text" maxLength={1000} required className="w-full rounded border border-white/25 bg-black p-2" />
        <button className="underline" type="submit" name="action" value="send">{t("Enviar")}</button>
      </form>
      <details>
        <summary>{t("Bloquear ou denunciar")}</summary>
        <form action={changeRoom} className="mt-2 space-y-2">
          <input type="hidden" name="room" value={id} />
          <label htmlFor="reason">{t("Motivo da denúncia")}</label>
          <textarea id="reason" name="text" maxLength={500} required className="w-full rounded border border-white/25 bg-black p-2" />
          <button className="mr-3 underline" type="submit" name="action" value="report">{t("Denunciar e bloquear")}</button>
          <button className="underline" type="submit" name="action" value="block" formNoValidate>{t("Bloquear")}</button>
        </form>
      </details>
    </main>
  );
}
