-- TaskPet v3 — Schema pulito, RLS blindato e RPC atomica
-- Eseguibile in SQL Editor di Supabase (sicuro anche se rieseguito)

create extension if not exists pgcrypto;

-- 1. PROFILI
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null default 'Avventuriero',
  friend_code text not null unique,
  pet_species text not null default 'guinea_pig',
  pet_name text not null default 'Nocciolina',
  background text not null default 'meadow',
  hunger integer not null default 65 check (hunger between 0 and 100),
  last_fed_at timestamptz not null default now(),
  is_dead boolean not null default false,
  hardcore_mode boolean not null default false,
  food integer not null default 2 check (food >= 0),
  coins integer not null default 50 check (coins >= 0),
  generation integer not null default 1 check (generation >= 1),
  equipped_items text[] not null default array['plant']::text[],
  owned_items text[] not null default array['plant']::text[],
  unlocked_backgrounds text[] not null default array['meadow', 'cozy_room']::text[],
  theme text not null default 'light' check (theme in ('light', 'pastel', 'dark')),
  color_id text not null default 'emerald',
  cuddles_date text,
  cuddles_count integer not null default 0,
  last_seen_notif_at timestamptz not null default '1970-01-01T00:00:00Z',
  updated_at timestamptz not null default now()
);

-- 2. AMICIZIE (bidirezionali)
create table if not exists public.friendships (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  friend_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (user_id, friend_id),
  check (user_id <> friend_id)
);

-- 3. TASK REALI (niente più JSON monolitico)
create table if not exists public.tasks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  scope text not null check (scope in ('day_urgent', 'day_generic', 'week_urgent', 'week_generic', 'scheduled')),
  scheduled_date text not null,
  urgent boolean not null default false,
  repeat_type text not null default 'none' check (repeat_type in ('none', 'daily', 'weekly', 'specific_days', 'monthly', 'yearly')),
  repeat_days integer[] not null default '{}'::integer[],
  completed_dates jsonb not null default '{}'::jsonb,
  shared_from_id uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tasks_user on public.tasks(user_id);

-- 4. COUNTDOWN
create table if not exists public.countdowns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  title text not null,
  target_date text not null,
  created_at timestamptz not null default now()
);

-- 5. TASK CONDIVISE (con vero stato pending -> accepted / rejected)
create table if not exists public.shared_tasks (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  category text not null check (category in ('day_urgent', 'day_generic', 'week_urgent', 'week_generic', 'scheduled')),
  task_title text not null,
  scheduled_date text not null,
  urgent boolean not null default false,
  repeat_type text not null default 'none' check (repeat_type in ('none', 'daily', 'weekly', 'specific_days', 'monthly', 'yearly')),
  repeat_days integer[] not null default '{}'::integer[],
  status text not null default 'pending' check (status in ('pending', 'accepted', 'rejected')),
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);

-- 6. VERIFICHE PEER-TO-PEER (collegate tramite task_id univoco)
create table if not exists public.task_verifications (
  id uuid primary key default gen_random_uuid(),
  task_id uuid references public.tasks(id) on delete set null,
  target_date text not null,
  sender_id uuid not null references public.profiles(id) on delete cascade,
  verifier_id uuid not null references public.profiles(id) on delete cascade,
  task_title text not null,
  reward_type text not null check (reward_type in ('food', 'coins')),
  reward_amount integer not null check (reward_amount > 0),
  proof_photo_url text,
  proof_note text not null default '',
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reward_claimed boolean not null default false,
  created_at timestamptz not null default now(),
  check (sender_id <> verifier_id)
);

-- 7. NUDGE
create table if not exists public.nudges (
  id uuid primary key default gen_random_uuid(),
  sender_id uuid not null references public.profiles(id) on delete cascade,
  receiver_id uuid not null references public.profiles(id) on delete cascade,
  message text not null,
  created_at timestamptz not null default now(),
  check (sender_id <> receiver_id)
);

-- 8. SOTTOSCRIZIONI WEB PUSH
create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now()
);

-- ROW LEVEL SECURITY
alter table public.profiles enable row level security;
alter table public.friendships enable row level security;
alter table public.tasks enable row level security;
alter table public.countdowns enable row level security;
alter table public.shared_tasks enable row level security;
alter table public.task_verifications enable row level security;
alter table public.nudges enable row level security;
alter table public.push_subscriptions enable row level security;

-- Policy: profiles
drop policy if exists "profiles_select_auth" on public.profiles;
create policy "profiles_select_auth" on public.profiles
  for select using (auth.role() = 'authenticated');

drop policy if exists "profiles_insert_own" on public.profiles;
create policy "profiles_insert_own" on public.profiles
  for insert with check (auth.uid() = id);

drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles
  for update using (auth.uid() = id) with check (auth.uid() = id);

-- Policy: friendships
drop policy if exists "friendships_select_involved" on public.friendships;
create policy "friendships_select_involved" on public.friendships
  for select using (auth.uid() = user_id or auth.uid() = friend_id);

drop policy if exists "friendships_insert_own" on public.friendships;
create policy "friendships_insert_own" on public.friendships
  for insert with check (auth.uid() = user_id);

drop policy if exists "friendships_delete_involved" on public.friendships;
create policy "friendships_delete_involved" on public.friendships
  for delete using (auth.uid() = user_id or auth.uid() = friend_id);

-- Policy: tasks
drop policy if exists "tasks_all_own" on public.tasks;
create policy "tasks_all_own" on public.tasks
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Policy: countdowns
drop policy if exists "countdowns_all_own" on public.countdowns;
create policy "countdowns_all_own" on public.countdowns
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Policy: shared_tasks (3 policy sicure, nessuna cancellazione diretta)
drop policy if exists "shared_tasks_insert_sender" on public.shared_tasks;
create policy "shared_tasks_insert_sender" on public.shared_tasks
  for insert with check (auth.uid() = sender_id and status = 'pending');

drop policy if exists "shared_tasks_select_involved" on public.shared_tasks;
create policy "shared_tasks_select_involved" on public.shared_tasks
  for select using (auth.uid() = sender_id or auth.uid() = receiver_id);

drop policy if exists "shared_tasks_update_receiver" on public.shared_tasks;
create policy "shared_tasks_update_receiver" on public.shared_tasks
  for update using (auth.uid() = receiver_id and status = 'pending')
  with check (auth.uid() = receiver_id and status in ('accepted', 'rejected'));

-- Policy: task_verifications (3 policy sicure, nessuna cancellazione diretta)
drop policy if exists "verifications_insert_sender" on public.task_verifications;
create policy "verifications_insert_sender" on public.task_verifications
  for insert with check (
    auth.uid() = sender_id
    and status = 'pending'
    and reward_claimed = false
  );

drop policy if exists "verifications_select_involved" on public.task_verifications;
create policy "verifications_select_involved" on public.task_verifications
  for select using (auth.uid() = sender_id or auth.uid() = verifier_id);

drop policy if exists "verifications_update_verifier" on public.task_verifications;
create policy "verifications_update_verifier" on public.task_verifications
  for update using (auth.uid() = verifier_id and status = 'pending')
  with check (auth.uid() = verifier_id and status in ('approved', 'rejected'));

-- Policy: nudges
drop policy if exists "nudges_insert_sender" on public.nudges;
create policy "nudges_insert_sender" on public.nudges
  for insert with check (auth.uid() = sender_id);

drop policy if exists "nudges_select_involved" on public.nudges;
create policy "nudges_select_involved" on public.nudges
  for select using (auth.uid() = sender_id or auth.uid() = receiver_id);

-- Policy: push_subscriptions (1 policy: solo il proprietario)
drop policy if exists "push_subs_all_own" on public.push_subscriptions;
create policy "push_subs_all_own" on public.push_subscriptions
  for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- TRIGGER: creazione automatica profilo alla registrazione
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_username text;
  v_prefix text;
  v_code text;
begin
  v_username := coalesce(nullif(trim(new.raw_user_meta_data->>'username'), ''), split_part(new.email, '@', 1), 'Utente');
  v_prefix := upper(regexp_replace(v_username, '[^a-zA-Z0-9]', '', 'g'));
  if length(v_prefix) = 0 then v_prefix := 'PET'; end if;
  v_prefix := left(v_prefix, 5);
  v_code := v_prefix || '-' || upper(left(replace(new.id::text, '-', ''), 4));

  insert into public.profiles (id, username, friend_code, pet_species, pet_name)
  values (
    new.id,
    v_username,
    v_code,
    coalesce(nullif(new.raw_user_meta_data->>'pet_species', ''), 'guinea_pig'),
    coalesce(nullif(trim(new.raw_user_meta_data->>'pet_name'), ''), 'Nocciolina')
  )
  on conflict (id) do nothing;

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RPC ATOMICA: accredita le verifiche approvate/rifiutate una sola volta
create or replace function public.claim_verification_results()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_row record;
  v_food integer := 0;
  v_coins integer := 0;
  v_approved integer := 0;
  v_rejected integer := 0;
begin
  if v_uid is null then
    raise exception 'Not authenticated';
  end if;

  for v_row in
    select *
    from public.task_verifications
    where sender_id = v_uid
      and status in ('approved', 'rejected')
      and reward_claimed = false
    for update
  loop
    update public.task_verifications
    set reward_claimed = true
    where id = v_row.id;

    if v_row.status = 'approved' then
      v_approved := v_approved + 1;
      if v_row.reward_type = 'food' then
        v_food := v_food + v_row.reward_amount;
      else
        v_coins := v_coins + v_row.reward_amount;
      end if;

      if v_row.task_id is not null then
        update public.tasks
        set completed_dates = jsonb_set(
              coalesce(completed_dates, '{}'::jsonb),
              array[v_row.target_date],
              jsonb_build_object(
                'done', true,
                'pending', false,
                'verified', true,
                'proof_url', v_row.proof_photo_url,
                'proof_note', coalesce(v_row.proof_note, ''),
                'completed_at', to_char(now(), 'YYYY-MM-DD"T"HH24:MI:SS"Z"')
              ),
              true
            ),
            updated_at = now()
        where id = v_row.task_id and user_id = v_uid;
      end if;
    else
      v_rejected := v_rejected + 1;
      if v_row.task_id is not null then
        update public.tasks
        set completed_dates = coalesce(completed_dates, '{}'::jsonb) - v_row.target_date,
            updated_at = now()
        where id = v_row.task_id and user_id = v_uid;
      end if;
    end if;
  end loop;

  if v_food > 0 or v_coins > 0 then
    update public.profiles
    set food = food + v_food,
        coins = coins + v_coins,
        updated_at = now()
    where id = v_uid;
  end if;

  return jsonb_build_object(
    'added_food', v_food,
    'added_coins', v_coins,
    'approved_count', v_approved,
    'rejected_count', v_rejected
  );
end;
$$;

grant execute on function public.claim_verification_results() to authenticated;

-- STORAGE BUCKET per foto prova
insert into storage.buckets (id, name, public)
values ('task-proofs', 'task-proofs', true)
on conflict (id) do nothing;

drop policy if exists "proofs_public_read" on storage.objects;
create policy "proofs_public_read" on storage.objects
  for select using (bucket_id = 'task-proofs');

drop policy if exists "proofs_insert_own" on storage.objects;
create policy "proofs_insert_own" on storage.objects
  for insert with check (
    bucket_id = 'task-proofs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

drop policy if exists "proofs_delete_own" on storage.objects;
create policy "proofs_delete_own" on storage.objects
  for delete using (
    bucket_id = 'task-proofs'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

-- REALTIME PUBLICATION
do $$
declare
  t text;
begin
  foreach t in array array['profiles', 'friendships', 'tasks', 'countdowns', 'shared_tasks', 'task_verifications', 'nudges'] loop
    begin
      execute format('alter publication supabase_realtime add table public.%I', t);
    exception when duplicate_object then
      null;
    end;
  end loop;
end $$;
