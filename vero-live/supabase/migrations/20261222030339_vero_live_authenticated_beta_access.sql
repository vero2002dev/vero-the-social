create schema vero_live;
revoke all on schema vero_live from public, anon, authenticated;
grant usage on schema vero_live to authenticated;
create table vero_live.beta_requests(
 user_id uuid primary key references auth.users(id) on delete cascade,
 requested_at timestamptz not null default now()
);
create table vero_live.adult_checks(
 user_id uuid primary key references auth.users(id) on delete cascade,
 checked_at timestamptz not null,
 expires_at timestamptz not null,
 revoked_at timestamptz,
 check(expires_at>checked_at)
);
alter table vero_live.beta_requests enable row level security;
alter table vero_live.adult_checks enable row level security;
revoke all on all tables in schema vero_live from public,anon,authenticated;
create function vero_live.my_status(request_access boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 me uuid := auth.uid();
 ok boolean;
 terms boolean;
 identity_checked boolean;
 age_checked boolean;
 enrolled boolean;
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
 if request_access is false then delete from vero_live.beta_requests where user_id=me;end if;
 if not coalesce(ok,false) then return jsonb_build_object('available',false,'eligible',false);end if;
 if request_access is true then insert into vero_live.beta_requests(user_id) values(me) on conflict do nothing;end if;
 enrolled:=exists(select 1 from vero_live.beta_requests where user_id=me);
 age_checked:=exists(select 1 from vero_live.adult_checks a where a.user_id=me and a.checked_at<=now() and a.expires_at>now() and a.revoked_at is null);
 return jsonb_build_object('available',true,'terms',terms,'verified',identity_checked,'adult',age_checked,'requested',enrolled,'eligible',enrolled and terms and identity_checked and age_checked);
end;$$;
revoke all on function vero_live.my_status(boolean) from public,anon,authenticated;
grant execute on function vero_live.my_status(boolean) to authenticated;
create function public.vero_live_status(request_access boolean default null) returns jsonb
language sql security invoker set search_path='' as $$ select vero_live.my_status(request_access) $$;
revoke all on function public.vero_live_status(boolean) from public,anon,authenticated;
grant execute on function public.vero_live_status(boolean) to authenticated;
