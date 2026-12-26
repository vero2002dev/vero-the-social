create table vero_live.intake_settings(
 singleton boolean primary key default true check(singleton),
 accepting boolean not null default true,
 updated_at timestamptz not null default now()
);
alter table vero_live.intake_settings enable row level security;
revoke all on vero_live.intake_settings from public,anon,authenticated;
insert into vero_live.intake_settings(singleton) values(true);
CREATE OR REPLACE FUNCTION vero_live.my_status(request_access boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
 me uuid := auth.uid();
 ok boolean;
 terms boolean;
 identity_checked boolean;
 age_checked boolean;
 enrolled boolean;
 accepting_now boolean;
begin
 if me is null or not exists(
 select 1 from auth.users u join auth.sessions se on se.user_id=u.id
 where u.id=me and se.id=(auth.jwt()->>'session_id')::uuid and (se.not_after is null or se.not_after>now())
 and u.deleted_at is null and not u.is_anonymous and u.email_confirmed_at is not null
 and (u.banned_until is null or u.banned_until<=now())
 ) then raise exception 'Session required' using errcode='42501';end if;
 select p.banned_at is null and not exists(select 1 from public.bans b where b.user_id=me),
 p.terms_accepted_at is not null,coalesce(p.verification_status::text='verified',false)
 into ok,terms,identity_checked from public.profiles p where p.id=me;
 
 if not coalesce(ok,false) then return jsonb_build_object('available',false,'eligible',false);end if;
 select accepting into accepting_now from vero_live.intake_settings where singleton for share;
 if exists(select 1 from public.admin_users a where a.user_id=me) then
   return jsonb_build_object('available',true,'admin',true,'eligible',false,'accepting',accepting_now,
    'overview',jsonb_build_object(
      'profiles',(select count(*) from public.profiles),
      'requests',(select count(*) from vero_live.beta_requests),
      'pending',(select count(*) from public.verification_requests where status='pending'),
      'matches',(select count(*) from public.matches),
      'reports',(select count(*) from public.reports),
      'checked',(select count(*) from vero_live.adult_checks a where a.checked_at<=now() and a.expires_at>now() and a.revoked_at is null)
    ));
 end if;
 if request_access is false then delete from vero_live.beta_requests where user_id=me;end if;
 if request_access is true and accepting_now then insert into vero_live.beta_requests(user_id) values(me) on conflict do nothing;end if;
 enrolled:=exists(select 1 from vero_live.beta_requests where user_id=me);
 age_checked:=exists(select 1 from vero_live.adult_checks a where a.user_id=me and a.checked_at<=now() and a.expires_at>now() and a.revoked_at is null);
 return jsonb_build_object('available',true,'accepting',accepting_now,'terms',terms,'verified',identity_checked,'adult',age_checked,'requested',enrolled,'eligible',enrolled and terms and identity_checked and age_checked);
end;$function$
;
create function vero_live.set_intake(accepting_new boolean,expected boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 if accepting_new is null or expected is null or not exists(select 1 from public.admin_users a where a.user_id=auth.uid()) then
 raise exception 'Restricted' using errcode='42501';end if;
 perform 1 from vero_live.intake_settings where singleton for update;
 if (vero_live.my_status(null)->>'admin')::boolean is not true then raise exception 'Restricted' using errcode='42501';end if;
 update vero_live.intake_settings set accepting=accepting_new,updated_at=now() where singleton and accepting=expected;
 return vero_live.my_status(null);
end;$$;
revoke all on function vero_live.set_intake(boolean,boolean) from public,anon,authenticated;
grant execute on function vero_live.set_intake(boolean,boolean) to authenticated;
create function public.vero_live_set_intake(accepting_new boolean,expected boolean) returns jsonb
language sql security invoker set search_path='' as $$select vero_live.set_intake(accepting_new,expected)$$;
revoke all on function public.vero_live_set_intake(boolean,boolean) from public,anon,authenticated;
grant execute on function public.vero_live_set_intake(boolean,boolean) to authenticated;
