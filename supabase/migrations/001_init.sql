-- Fit with Us: základní schéma
-- Pobočky, profily klientů, členské karty, vstupy (pípnutí kartou), kredity.

create table public.gyms (
  id           smallint generated always as identity primary key,
  name         text not null,
  city         text not null,
  address      text,
  capacity     int  not null default 100 check (capacity > 0),
  opens_at     time not null default '06:00',
  closes_at    time not null default '22:00',
  created_at   timestamptz not null default now()
);

create table public.profiles (
  id           uuid primary key references auth.users(id) on delete cascade,
  full_name    text not null,
  email        text not null,
  phone        text not null,
  home_gym_id  smallint references public.gyms(id),
  created_at   timestamptz not null default now()
);

-- Členská karta: přiřazuje recepce, klient ji jen vidí
create table public.member_cards (
  id           bigint generated always as identity primary key,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  card_number  text not null unique,
  active       boolean not null default true,
  issued_at    timestamptz not null default now()
);
create unique index member_cards_one_active on public.member_cards(profile_id) where active;

-- Vstup do fitka: vzniká pípnutím karty na recepci, odchod doplní checked_out_at
create table public.check_ins (
  id             bigint generated always as identity primary key,
  profile_id     uuid not null references public.profiles(id) on delete cascade,
  gym_id         smallint not null references public.gyms(id),
  card_id        bigint references public.member_cards(id),
  checked_in_at  timestamptz not null default now(),
  checked_out_at timestamptz
);
create index check_ins_gym_time on public.check_ins(gym_id, checked_in_at);
create index check_ins_profile on public.check_ins(profile_id, checked_in_at desc);

-- Kredit: nabití (+) a útrata (−). Zůstatek = součet.
create table public.credit_transactions (
  id           bigint generated always as identity primary key,
  profile_id   uuid not null references public.profiles(id) on delete cascade,
  amount       numeric(10,2) not null check (amount <> 0),
  kind         text not null check (kind in ('topup','purchase','entry','refund','adjustment')),
  description  text not null,
  gym_id       smallint references public.gyms(id),
  created_at   timestamptz not null default now()
);
create index credit_tx_profile on public.credit_transactions(profile_id, created_at desc);

-- Profil se založí sám při registraci (jméno a telefon z registračního formuláře)
create function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (id, full_name, email, phone, home_gym_id)
  values (
    new.id,
    coalesce(new.raw_user_meta_data->>'full_name', ''),
    new.email,
    coalesce(new.raw_user_meta_data->>'phone', ''),
    nullif(new.raw_user_meta_data->>'home_gym_id', '')::smallint
  );
  return new;
end $$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Zůstatek kreditu přihlášeného klienta
create view public.my_credit with (security_invoker = true) as
  select profile_id, coalesce(sum(amount), 0)::numeric(10,2) as balance
  from public.credit_transactions
  where profile_id = auth.uid()
  group by profile_id;

-- Obsazenost všech poboček teď (lidé uvnitř = vstup bez odchodu za posledních 4 h)
create function public.gym_occupancy()
returns table (gym_id smallint, people int, capacity int)
language sql stable security definer set search_path = '' as $$
  select g.id, count(c.id)::int, g.capacity
  from public.gyms g
  left join public.check_ins c
    on c.gym_id = g.id
   and c.checked_out_at is null
   and c.checked_in_at > now() - interval '4 hours'
  group by g.id, g.capacity
  order by g.id;
$$;

-- Průměrná obsazenost po hodinách pro dnešní den v týdnu (posledních 8 týdnů)
create function public.gym_hourly(p_gym_id smallint)
returns table (hour int, avg_people numeric)
language sql stable security definer set search_path = '' as $$
  with hours as (select generate_series(0,23) as h),
  days as (
    select (current_date - 7*w)::date as d from generate_series(1,8) w
  ),
  samples as (
    select d.d, h.h,
      (select count(*) from public.check_ins c
        where c.gym_id = p_gym_id
          and c.checked_in_at <= ((d.d + make_interval(hours => h.h, mins => 30)) at time zone 'Europe/Prague')
          and coalesce(c.checked_out_at, c.checked_in_at + interval '90 minutes')
              > ((d.d + make_interval(hours => h.h, mins => 30)) at time zone 'Europe/Prague')
      ) as n
    from days d cross join hours h
  )
  select h, round(avg(n), 1) from samples group by h order by h;
$$;

-- Bezpečnost: klient vidí jen svoje data, pobočky vidí každý
alter table public.gyms enable row level security;
alter table public.profiles enable row level security;
alter table public.member_cards enable row level security;
alter table public.check_ins enable row level security;
alter table public.credit_transactions enable row level security;

create policy "gyms readable" on public.gyms for select to anon, authenticated using (true);

create policy "own profile read" on public.profiles for select to authenticated using (id = (select auth.uid()));
create policy "own profile update" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "own cards read" on public.member_cards for select to authenticated using (profile_id = (select auth.uid()));
create policy "own check-ins read" on public.check_ins for select to authenticated using (profile_id = (select auth.uid()));
create policy "own credit read" on public.credit_transactions for select to authenticated using (profile_id = (select auth.uid()));

-- Klient si smí změnit jen jméno, telefon a domovské fitko
revoke update on public.profiles from authenticated;
grant update (full_name, phone, home_gym_id) on public.profiles to authenticated;

revoke execute on function public.handle_new_user() from public, anon, authenticated;
grant execute on function public.gym_occupancy() to anon, authenticated;
grant execute on function public.gym_hourly(smallint) to anon, authenticated;
