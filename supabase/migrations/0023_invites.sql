-- 0023: Property invites.
-- The invite-member Edge Function and InviteMemberModal always wrote to an
-- `invites` table that no migration created, so invites could never work.
-- This creates the table, restricts management to landlord/agent members,
-- lets an invitee read invites issued to their email, and provides a
-- SECURITY DEFINER accept RPC (used by /signup and /login) that validates
-- token + expiry + email match before creating/updating the membership.

create table if not exists public.invites (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.properties(id) on delete cascade,
  email text not null,
  role public.user_role not null default 'tenant',
  invited_by uuid references public.profiles(id) on delete set null,
  token text not null unique default gen_random_uuid()::text,
  status text not null default 'pending' check (status in ('pending', 'accepted', 'revoked')),
  expires_at timestamptz not null default (now() + interval '7 days'),
  created_at timestamptz not null default now()
);

alter table public.invites enable row level security;

create policy invites_manage on public.invites for all
  using (public.is_property_member(property_id, array['landlord', 'agent']::public.user_role[]))
  with check (public.is_property_member(property_id, array['landlord', 'agent']::public.user_role[]));

create policy invites_invitee_read on public.invites for select
  using (lower(email) = lower(coalesce(auth.jwt() ->> 'email', '')));

create or replace function public.accept_property_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.invites%rowtype;
  v_user uuid := auth.uid();
begin
  if v_user is null then
    raise exception 'not authenticated';
  end if;
  if coalesce(auth.jwt() ->> 'email', '') = '' then
    raise exception 'authenticated user has no email';
  end if;

  select * into v_invite from public.invites where token = invite_token for update;
  if not found then
    raise exception 'invite not found';
  end if;
  if v_invite.status <> 'pending' then
    raise exception 'invite is no longer valid';
  end if;
  if v_invite.expires_at < now() then
    raise exception 'invite expired';
  end if;
  if lower(v_invite.email) <> lower(auth.jwt() ->> 'email') then
    raise exception 'invite was issued to a different email';
  end if;

  insert into public.property_memberships (property_id, user_id, role, status)
  values (v_invite.property_id, v_user, v_invite.role, 'active')
  on conflict (property_id, user_id)
  do update set role = excluded.role, status = 'active';

  update public.invites set status = 'accepted' where id = v_invite.id;
  return v_invite.property_id;
end;
$$;

revoke all on function public.accept_property_invite(text) from public;
grant execute on function public.accept_property_invite(text) to authenticated;
