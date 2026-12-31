import { createServiceClient } from "@/lib/supabase/server";
import { requireAdmin, validReportId } from '@/lib/supabase/admin-user';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import Link from 'next/link';

export default async function AdminReportsPage({searchParams}:{searchParams:Promise<{view?:string;before?:string;result?:string}>}) {
    const {db:supabase,user}=await requireAdmin();
    const params=await searchParams;
    if(usesConnectedSchema()){
      const reviewed=params.view==='reviewed';
      const before=validReportId(params.before)?params.before:undefined;
      const {data,error}=await createServiceClient().rpc('vero_admin_report_list',{p_actor:user.id,p_reviewed:reviewed,p_before:before});
      const reports=data?.slice(0,30)||[];
      const messages:Record<string,string>={saved:'Decisão registada.',reviewed:'Esta denúncia já foi revista.',protected:'Não é possível suspender uma conta administrativa.',invalid:'Confirma a decisão e escreve um motivo válido.',missing:'Denúncia ou perfil indisponível.',error:'Não foi possível guardar a decisão.'};
      return <section className="va-page">
        <header className="va-heading"><div><h1>Denúncias</h1><p>Revisão manual de segurança da comunidade.</p></div></header>
        <nav className="va-tabs" aria-label="Estado das denúncias"><Link href="/admin/reports" aria-current={!reviewed?'page':undefined}>Por rever</Link><Link href="/admin/reports?view=reviewed" aria-current={reviewed?'page':undefined}>Revistas</Link></nav>
        {params.result&&Object.prototype.hasOwnProperty.call(messages,params.result)&&<p role={params.result==='saved'?'status':'alert'} className="va-alert">{messages[params.result]}</p>}
        {error?<p role="alert" className="va-alert">Não foi possível carregar as denúncias.</p>:reports.length===0?<div className="va-empty"><h2>{reviewed?'Não há decisões registadas.':'Não há denúncias por rever.'}</h2></div>:
        <div className="va-list">{reports.map(r=><article className="va-report" key={r.id}>
          <div className="va-report-head"><div><span className="va-note">Denúncia #{r.id}</span><h2>{r.reported_name}</h2></div><span className="va-status">{r.decision==='suspend'?'Suspensão':r.decision==='dismiss'?'Arquivada':r.suspended?'Conta já suspensa':'Por rever'}</span></div>
          <dl className="va-details"><div><dt>Denunciante</dt><dd>{r.reporter_name}</dd></div><div><dt>Perfil denunciado (ID)</dt><dd className="va-id">{r.reported_id}</dd></div><div><dt>Motivo</dt><dd>{r.reason}</dd></div>{r.details&&<div><dt>Detalhes</dt><dd>{r.details}</dd></div>}</dl>
          {r.decision?<div className="va-decision"><h3>Decisão registada</h3><p>{r.note}</p><small>{r.reviewed_at?new Intl.DateTimeFormat('pt-PT',{dateStyle:'medium',timeStyle:'short',timeZone:'Europe/Lisbon'}).format(new Date(r.reviewed_at)):''}</small></div>:
          <form method="POST" action="/api/admin/reports" className="va-review-form">
            <input type="hidden" name="id" value={r.id}/>
            <label>Justificação da decisão<textarea name="note" maxLength={500} required rows={3} placeholder="Motivo da decisão de moderação"/></label>
            <label>Decisão<select name="action" required defaultValue=""><option value="" disabled>Escolher decisão</option><option value="dismiss">Arquivar sem suspender</option>{!r.protected_admin&&<option value="suspend">Suspender acesso à VERO</option>}</select></label>
            {r.protected_admin&&<p className="va-note">Conta administrativa protegida contra suspensão.</p>}
            <label className="va-confirm"><input type="checkbox" name="confirmed" value="yes" required/>Confirmo que revi a denúncia e a decisão.</label>
            <button type="submit" className="va-primary">Registar decisão</button>
          </form>}
        </article>)}</div>}
        <div className="va-pagination">{before&&<Link className="va-secondary" href={reviewed?'/admin/reports?view=reviewed':'/admin/reports'}>Voltar ao início</Link>}{data&&data.length>30&&<Link className="va-secondary" href={'/admin/reports?view='+(reviewed?'reviewed':'pending')+'&before='+reports[reports.length-1].id}>Mais denúncias →</Link>}</div>
      </section>;
    }

    // Fetch Reports with Reporter and Reported Profile details
    const { data: reports } = await supabase
        .from('reports')
        .select(`
            *,
            reporter:profiles!reporter_id(display_name, avatar_url),
            reported:profiles!reported_profile_id(display_name, avatar_url, profile_type)
        `)
        .order('created_at', { ascending: false });

    return (
        <div className="p-8">
            <h1 className="text-2xl font-bold mb-6">User Reports</h1>

            <div className="bg-gray-900 border border-white/5 rounded-2xl overflow-hidden">
                <table className="w-full text-left text-sm text-gray-400">
                    <thead className="bg-white/5 text-xs uppercase font-bold text-gray-300">
                        <tr>
                            <th className="px-6 py-4">Status</th>
                            <th className="px-6 py-4">Reported User</th>
                            <th className="px-6 py-4">Reason</th>
                            <th className="px-6 py-4">Details</th>
                            <th className="px-6 py-4">Reporter</th>
                            <th className="px-6 py-4">Date</th>
                            <th className="px-6 py-4 text-right">Actions</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                        {reports?.map((report: any) => (
                            <tr key={report.id} className="hover:bg-white/5 transition-colors">
                                <td className="px-6 py-4">
                                    {report.resolved_at ? (
                                        <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-green-500/10 text-green-500">
                                            Resolved
                                        </span>
                                    ) : (
                                        <span className="inline-flex items-center px-2 py-1 rounded-full text-xs font-medium bg-red-500/10 text-red-500 animate-pulse">
                                            Pending
                                        </span>
                                    )}
                                </td>
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-3">
                                        <img src={report.reported?.avatar_url || 'https://placehold.co/100'} className="w-8 h-8 rounded-full object-cover" />
                                        <span className="font-bold text-white">{report.reported?.display_name || 'Unknown'}</span>
                                    </div>
                                </td>
                                <td className="px-6 py-4 font-bold text-white">{report.reason}</td>
                                <td className="px-6 py-4 max-w-xs truncate">{report.details || '-'}</td>
                                <td className="px-6 py-4">
                                    <div className="flex items-center gap-2">
                                        <span className="text-xs">{report.reporter?.display_name || 'Unknown'}</span>
                                    </div>
                                </td>
                                <td className="px-6 py-4 text-xs">
                                    {new Date(report.created_at).toLocaleDateString()}
                                </td>
                                <td className="px-6 py-4 text-right">
                                    {!report.resolved_at && (
                                        <div className="flex justify-end gap-2">
                                            <form action="/api/admin/reports" method="POST">
                                                <input type="hidden" name="id" value={report.id} />
                                                <input type="hidden" name="action" value="dismiss" />
                                                <button type="submit" className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded text-xs text-white">Dismiss</button>
                                            </form>

                                            <form action="/api/admin/reports" method="POST">
                                                <input type="hidden" name="id" value={report.id} />
                                                <input type="hidden" name="reported_profile_id" value={report.reported_profile_id} />
                                                <input type="hidden" name="action" value="ban" />
                                                <button type="submit" className="px-3 py-1 bg-red-500 hover:bg-red-600 rounded text-xs text-white font-bold">Ban User</button>
                                            </form>
                                        </div>
                                    )}
                                </td>
                            </tr>
                        ))}
                        {reports?.length === 0 && (
                            <tr>
                                <td colSpan={7} className="px-6 py-12 text-center text-gray-500">
                                    No reports found. Good job!
                                </td>
                            </tr>
                        )}
                    </tbody>
                </table>
            </div>
        </div>
    );
}
