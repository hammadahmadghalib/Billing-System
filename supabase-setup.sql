-- =====================================================================
-- Dukaan Bill  -  Supabase setup (ek hi baar chalana hai)
-- Yeh SQL app (cloud.js) aur admin.html ke saath match karti hai.
-- =====================================================================
-- PEHLE dashboard mein admin user banayen:
--   Authentication > Users > Add user > Create new user
--   Email: hammad463905@gmail.com   Password: apna mazboot password
--   "Auto Confirm User" ON rakhein.
-- PHIR Authentication > Sign In / Providers > Email mein "Confirm email" OFF karein.
-- PHIR yeh poora SQL, SQL Editor mein paste kar ke Run karein.
-- Dobara chalane se data nahi mitta.
-- =====================================================================

-- ---------- Tables ----------
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create table if not exists public.shops (
  id            uuid primary key references auth.users(id) on delete cascade,
  shop_name     text not null,
  owner_phone   text,
  address       text,
  business_type text not null default 'restaurant',
  status        text not null default 'active' check (status in ('active', 'blocked')),
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null,
  last_seen     timestamptz,
  profile       jsonb            -- settings, items, udhaar payments (cloud backup)
);

create table if not exists public.payments (
  id         bigint generated always as identity primary key,
  shop_id    uuid not null references public.shops(id) on delete cascade,
  amount     numeric not null default 0,
  days       integer not null,
  note       text,
  created_at timestamptz not null default now()
);
create index if not exists payments_shop_idx on public.payments(shop_id);

create table if not exists public.bills (
  shop_id    uuid not null references public.shops(id) on delete cascade,
  id         text not null,
  bill_no    integer,
  total      numeric not null default 0,
  paid       numeric not null default 0,
  created_at timestamptz not null default now(),
  data       jsonb not null,
  primary key (shop_id, id)
);
create index if not exists bills_shop_created_idx on public.bills(shop_id, created_at desc);

-- ---------- Admin check ----------
create or replace function public.is_admin()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

-- ---------- Naya dukaandaar register hote hi dukaan ban jaye (7 din trial) ----------
create or replace function public.handle_new_user()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  m jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  t text  := coalesce(m->>'business_type', 'restaurant');
begin
  -- Admin jaise accounts (jin ke paas dukaan ka naam nahi) ke liye dukaan nahi banti
  if coalesce(trim(m->>'shop_name'), '') = '' then
    return new;
  end if;
  if t not in ('restaurant', 'mobile', 'pharmacy') then t := 'restaurant'; end if;
  insert into public.shops (id, shop_name, owner_phone, address, business_type, expires_at)
  values (new.id, left(trim(m->>'shop_name'), 100), left(coalesce(m->>'owner_phone', ''), 30),
          left(coalesce(m->>'address', ''), 200), t, now() + interval '7 days')
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Security (RLS) ----------
alter table public.admins   enable row level security;
alter table public.shops    enable row level security;
alter table public.payments enable row level security;
alter table public.bills    enable row level security;

revoke all on public.admins, public.shops, public.payments, public.bills from anon, authenticated;

-- Dukaandaar sirf apni dukaan padh sakta hai, aur sirf yeh columns badal sakta hai.
-- status aur expires_at sirf admin ke functions se badalte hain.
grant select on public.shops to authenticated;
grant update (shop_name, owner_phone, address, business_type, last_seen, profile) on public.shops to authenticated;

grant select, insert, update, delete on public.bills to authenticated;
grant select on public.payments to authenticated;

drop policy if exists shops_read on public.shops;
create policy shops_read on public.shops for select to authenticated
  using (id = auth.uid() or public.is_admin());

drop policy if exists shops_update_own on public.shops;
create policy shops_update_own on public.shops for update to authenticated
  using (id = auth.uid() and status = 'active')
  with check (id = auth.uid());

drop policy if exists payments_read on public.payments;
create policy payments_read on public.payments for select to authenticated
  using (shop_id = auth.uid() or public.is_admin());

-- Bills: sirf apne, aur blocked dukaan likh nahi sakti. Admin bills nahi dekh sakta (sirf ginti/sale).
drop policy if exists bills_read on public.bills;
create policy bills_read on public.bills for select to authenticated
  using (shop_id = auth.uid());

drop policy if exists bills_write on public.bills;
create policy bills_write on public.bills for insert to authenticated
  with check (shop_id = auth.uid()
              and exists (select 1 from public.shops s where s.id = auth.uid() and s.status = 'active'));

drop policy if exists bills_update on public.bills;
create policy bills_update on public.bills for update to authenticated
  using (shop_id = auth.uid()
         and exists (select 1 from public.shops s where s.id = auth.uid() and s.status = 'active'))
  with check (shop_id = auth.uid());

drop policy if exists bills_delete on public.bills;
create policy bills_delete on public.bills for delete to authenticated
  using (shop_id = auth.uid()
         and exists (select 1 from public.shops s where s.id = auth.uid() and s.status = 'active'));

-- ---------- Admin ke functions ----------

-- Renew: din badhao aur payment record karo
create or replace function public.admin_extend(p_shop uuid, p_days integer, p_amount numeric, p_note text)
returns timestamptz
language plpgsql security definer
set search_path = public
as $$
declare
  v timestamptz;
begin
  if not public.is_admin() then raise exception 'sirf admin'; end if;
  if p_days is null or p_days < 1 or p_days > 3660 then raise exception 'din 1 se 3660 ke darmiyan likhein'; end if;
  update public.shops
     set expires_at = greatest(expires_at, now()) + make_interval(days => p_days)
   where id = p_shop
   returning expires_at into v;
  if v is null then raise exception 'dukaan nahi mili'; end if;
  insert into public.payments (shop_id, amount, days, note)
  values (p_shop, greatest(coalesce(p_amount, 0), 0), p_days, left(coalesce(p_note, ''), 200));
  return v;
end;
$$;

-- Block / unblock ('blocked' ya 'active')
create or replace function public.admin_set_status(p_shop uuid, p_status text)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'sirf admin'; end if;
  if p_status not in ('active', 'blocked') then raise exception 'status galat hai'; end if;
  update public.shops set status = p_status where id = p_shop;
end;
$$;

-- Har dukaan ke bills ki ginti, sale aur aakhri bill (admin page ke liye)
create or replace function public.admin_shop_stats()
returns table (shop_id uuid, bill_count bigint, total_sales numeric, last_bill_at timestamptz)
language plpgsql stable security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'sirf admin'; end if;
  return query
    select b.shop_id, count(*)::bigint, coalesce(sum(b.total), 0), max(b.created_at)
    from public.bills b
    group by b.shop_id;
end;
$$;

-- =====================================================================
-- TRAFFIC CONTROL (server ka load sambhalna)
-- =====================================================================

-- Admin ki taraf se control settings (sirf ek row)
create table if not exists public.app_settings (
  id                 integer primary key default 1 check (id = 1),
  maintenance        boolean not null default false,   -- true = cloud upload band, app offline chalti rahegi
  maintenance_msg    text    not null default '',
  sync_seconds       integer not null default 60  check (sync_seconds between 30 and 600),
  max_writes_per_min integer not null default 1200 check (max_writes_per_min between 60 and 100000)
);
insert into public.app_settings (id) values (1) on conflict do nothing;

-- Har dukaan ke liye 1 minute ka write counter
create table if not exists public.shop_rate (
  shop_id      uuid primary key references public.shops(id) on delete cascade,
  window_start timestamptz not null default now(),
  n            integer not null default 0
);

-- Bills ke liye upload ka waqt (admin ke traffic numbers ke liye)
alter table public.bills add column if not exists uploaded_at timestamptz not null default now();
create index if not exists bills_uploaded_idx on public.bills(uploaded_at);

alter table public.app_settings enable row level security;
alter table public.shop_rate    enable row level security;
revoke all on public.app_settings, public.shop_rate from anon, authenticated;

-- Profile (settings/items/udhaar) ka size 3MB se zyada na ho
do $$
begin
  if not exists (select 1 from pg_constraint where conname = 'shops_profile_size') then
    alter table public.shops add constraint shops_profile_size
      check (profile is null or octet_length(profile::text) <= 3000000);
  end if;
end $$;

-- Bills par guard: maintenance, bohat bara bill, aur 1 minute mein zyada writes
create or replace function public.bills_guard()
returns trigger
language plpgsql security definer
set search_path = public
as $$
declare
  s public.app_settings;
  v integer;
begin
  select * into s from public.app_settings where id = 1;
  if s.maintenance then
    raise exception 'maintenance: server par kaam chal raha hai';
  end if;
  if octet_length(new.data::text) > 200000 then
    raise exception 'bill bohat bara hai';
  end if;
  insert into public.shop_rate (shop_id, window_start, n) values (new.shop_id, now(), 1)
  on conflict (shop_id) do update set
    n            = case when shop_rate.window_start < now() - interval '1 minute' then 1 else shop_rate.n + 1 end,
    window_start = case when shop_rate.window_start < now() - interval '1 minute' then now() else shop_rate.window_start end
  returning n into v;
  if v > s.max_writes_per_min then
    raise exception 'rate limit: bohat zyada requests, thori der baad koshish karein';
  end if;
  return new;
end;
$$;

drop trigger if exists bills_guard_trg on public.bills;
create trigger bills_guard_trg
  before insert or update on public.bills
  for each row execute function public.bills_guard();

create or replace function public.is_maintenance()
returns boolean
language sql stable security definer
set search_path = public
as $$
  select coalesce((select maintenance from public.app_settings where id = 1), false);
$$;
grant execute on function public.is_maintenance() to authenticated;

-- Dukaan ki profile update par maintenance guard (admin ke functions par lagu nahi,
-- kyunke woh security definer hain aur current_user unka owner hota hai)
create or replace function public.shops_guard()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if current_user = 'authenticated' and public.is_maintenance() then
    raise exception 'maintenance: server par kaam chal raha hai';
  end if;
  return new;
end;
$$;

drop trigger if exists shops_guard_trg on public.shops;
create trigger shops_guard_trg
  before update on public.shops
  for each row execute function public.shops_guard();

-- App ko sirf yeh batata hai: maintenance, message, kitni der baad sync karna hai
create or replace function public.get_app_settings()
returns jsonb
language sql stable security definer
set search_path = public
as $$
  select jsonb_build_object('maintenance', maintenance, 'message', maintenance_msg, 'sync_seconds', sync_seconds)
  from public.app_settings where id = 1;
$$;

-- Admin: poori settings dekhna
create or replace function public.admin_get_settings()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare r public.app_settings;
begin
  if not public.is_admin() then raise exception 'sirf admin'; end if;
  select * into r from public.app_settings where id = 1;
  return to_jsonb(r);
end;
$$;

-- Admin: settings badalna
create or replace function public.admin_set_settings(p_maintenance boolean, p_msg text, p_sync integer, p_max integer)
returns void
language plpgsql security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'sirf admin'; end if;
  if p_sync < 30 or p_sync > 600 then raise exception 'sync 30 se 600 second ke darmiyan likhein'; end if;
  if p_max < 60 or p_max > 100000 then raise exception 'limit 60 se 100000 ke darmiyan likhein'; end if;
  update public.app_settings
     set maintenance = coalesce(p_maintenance, false), maintenance_msg = left(coalesce(p_msg, ''), 300),
         sync_seconds = p_sync, max_writes_per_min = p_max
   where id = 1;
end;
$$;

-- Admin: traffic ka haal
create or replace function public.admin_traffic_stats()
returns jsonb
language plpgsql stable security definer
set search_path = public
as $$
declare
  res jsonb;
begin
  if not public.is_admin() then raise exception 'sirf admin'; end if;
  select jsonb_build_object(
    'shops_total', (select count(*) from public.shops),
    'active_5m',   (select count(*) from public.shops where last_seen > now() - interval '5 minutes'),
    'active_1h',   (select count(*) from public.shops where last_seen > now() - interval '1 hour'),
    'active_24h',  (select count(*) from public.shops where last_seen > now() - interval '24 hours'),
    'bills_1h',    (select count(*) from public.bills where uploaded_at > now() - interval '1 hour'),
    'bills_24h',   (select count(*) from public.bills where uploaded_at > now() - interval '24 hours'),
    'bills_total', (select count(*) from public.bills),
    'db_mb',       round(pg_database_size(current_database()) / 1048576.0, 1),
    'busiest',     coalesce((
        select jsonb_agg(t) from (
          select s.id as shop_id, s.shop_name, count(*) as bills_24h
          from public.bills b join public.shops s on s.id = b.shop_id
          where b.uploaded_at > now() - interval '24 hours'
          group by s.id, s.shop_name order by count(*) desc limit 5) t), '[]'::jsonb)
  ) into res;
  return res;
end;
$$;

revoke execute on function
  public.get_app_settings(), public.admin_get_settings(),
  public.admin_set_settings(boolean, text, integer, integer), public.admin_traffic_stats()
  from public, anon, authenticated;
grant execute on function public.get_app_settings() to anon, authenticated;
grant execute on function
  public.admin_get_settings(), public.admin_set_settings(boolean, text, integer, integer),
  public.admin_traffic_stats()
  to authenticated;

-- Function ki ijazat: sirf login user, anonymous nahi
revoke execute on function
  public.is_admin(), public.admin_extend(uuid, integer, numeric, text),
  public.admin_set_status(uuid, text), public.admin_shop_stats()
  from public, anon;
grant execute on function
  public.is_admin(), public.admin_extend(uuid, integer, numeric, text),
  public.admin_set_status(uuid, text), public.admin_shop_stats()
  to authenticated;

-- ---------- Admin account ----------
-- Sirf us email ka account admin banta hai jo upar dashboard mein pehle bana chuke hain.
insert into public.admins (user_id)
select id from auth.users where lower(email) = lower('hammad463905@gmail.com')
on conflict do nothing;

-- Result mein admin_count = 1 aana chahiye. 0 aaye to pehle Authentication > Users mein user banayen, phir dobara Run karein.
select count(*) as admin_count from public.admins;
