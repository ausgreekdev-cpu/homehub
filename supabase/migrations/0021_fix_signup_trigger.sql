-- Fix: "Database error saving new user" on signup.
--
-- Root cause: the `handle_new_user` trigger runs as `security definer`, but RLS
-- is still enforced unless the function owner is a superuser. During signup
-- `auth.uid()` is null, so the `profiles_self` policy's
-- `with check (id = auth.uid())` rejects the insert -> signup returns 500.
--
-- Fix: recreate the trigger function with an explicit search_path and add an
-- RLS policy that permits the trigger (auth.uid() is null) to insert.

-- 1. Recreate the trigger function (search_path + security definer).
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, email, default_role)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'display_name', split_part(new.email, '@', 1)),
    new.email,
    coalesce((new.raw_user_meta_data->>'default_role')::public.user_role, 'tenant'::public.user_role)
  );
  return new;
end;
$$;

-- 2. Allow the trigger (auth.uid() is null during signup) to insert profiles.
drop policy if exists profiles_self on profiles;
create policy profiles_self on profiles for all
  using (id = auth.uid())
  with check (auth.uid() is null or id = auth.uid());

-- 3. Re-attach the trigger (idempotent).
drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
