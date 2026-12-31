import { createClient, createServiceClient } from '@/lib/supabase/server';
import { NextResponse } from 'next/server';
import { usesConnectedSchema } from '@/lib/supabase/schema-mode';
import { isSameOrigin, isUuid } from '@/lib/supabase/identity-verification';
import { validReportId } from '@/lib/supabase/admin-user';

export async function POST(request: Request) {
    if (!isSameOrigin(request)) return new Response(null,{status:403});
    const supabase = await createClient();

    // 1. Check Admin
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const { data: isAdmin, error: adminError } = await supabase.rpc('is_admin');
    if (adminError || isAdmin!==true) return NextResponse.json({ error: 'Forbidden' }, { status: 403 });

    // 2. Parse Body
    const formData = await request.formData();
    if(usesConnectedSchema()){
        const id=formData.get('id'), action=formData.get('action'), raw=formData.get('note');
        const note=typeof raw==='string'?raw.trim():'';
        const finish=(result:string)=>NextResponse.redirect(new URL('/admin/reports?result='+result,request.url),303);
        if(!validReportId(id)||(action!=='dismiss'&&action!=='suspend')||!note||note.length>500||formData.get('confirmed')!=='yes')return finish('invalid');
        const {data,error}=await createServiceClient().rpc('vero_admin_review_report',{p_actor:user.id,p_report:id,p_decision:action,p_note:note});
        return finish(error||!data?'error':data);
    }
    const id = formData.get('id') as string;
    const action = formData.get('action') as string;
    if (!isUuid(id) || (action!=='dismiss'&&action!=='ban')) {
        return NextResponse.json({ error: 'Missing fields' }, { status: 400 });
    }
    const {data:report,error:readError}=await supabase.from('reports').select('reported_profile_id,resolved_at').eq('id',id).maybeSingle();
    if(readError||!report||report.resolved_at)return new Response(null,{status:409});
    const reported_profile_id = report.reported_profile_id;
    if(action==='ban'&&reported_profile_id===user.id)return new Response(null,{status:403});

    try {
        if (action === 'dismiss') {
            // Close report
            const { error } = await supabase
                .from('reports')
                .update({
                    resolved_at: new Date().toISOString(),
                    resolved_by: user.id,
                    action_taken: 'dismissed'
                })
                .eq('id', id);
            if (error) throw error;

        } else if (action === 'ban') {
            // 1. Close report
            const { error: e1 } = await supabase
                .from('reports')
                .update({
                    resolved_at: new Date().toISOString(),
                    resolved_by: user.id,
                    action_taken: 'banned_user'
                })
                .eq('id', id);
            if (e1) throw e1;

            // 2. Ban User in Profiles
            if (reported_profile_id) {
                const { error: e2 } = await supabase
                    .from('profiles')
                    .update({ verification_status: 'banned' })
                    .eq('id', reported_profile_id);
                if (e2) throw e2;
            }
        }

        return NextResponse.redirect(new URL('/admin/reports', request.url), 303);

    } catch (error) {
        console.error('Error processing report:', error);
        return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
    }
}
