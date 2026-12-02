-- ============================================================================
-- Telegram Web — Supabase schema
-- Run in: Supabase Dashboard → SQL Editor → New query → Run
-- Tables, helper functions, RLS policies, storage bucket, signup trigger, realtime.
-- ============================================================================
create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id            uuid primary key references auth.users (id) on delete cascade,
  username      text unique,
  display_name  text not null default 'New user',
  avatar_url    text,
  created_at    timestamptz not null default now()
);

create table if not exists public.chats (
  id          uuid primary key default gen_random_uuid(),
  title       text,
  type        text not null check (type in ('direct', 'group', 'channel', 'saved')),
  avatar_url  text,
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table if not exists public.chat_members (
  chat_id    uuid not null references public.chats (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  role       text not null default 'member' check (role in ('owner', 'admin', 'member')),
  joined_at  timestamptz not null default now(),
  primary key (chat_id, user_id)
);

create table if not exists public.messages (
  id          uuid primary key default gen_random_uuid(),
  chat_id     uuid not null references public.chats (id) on delete cascade,
  sender_id   uuid not null references public.profiles (id) on delete cascade,
  body        text,
  media_url   text,
  media_type  text,
  reply_to    uuid references public.messages (id) on delete set null,
  created_at  timestamptz not null default now(),
  edited_at   timestamptz,
  deleted_at  timestamptz,
  constraint messages_content_check check (body is not null or media_url is not null)
);

create table if not exists public.message_reads (
  message_id uuid not null references public.messages (id) on delete cascade,
  user_id    uuid not null references public.profiles (id) on delete cascade,
  read_at    timestamptz not null default now(),
  primary key (message_id, user_id)
);

create index if not exists messages_chat_created_idx on public.messages (chat_id, created_at desc);
create index if not exists messages_sender_idx on public.messages (sender_id);
create index if not exists chat_members_user_idx on public.chat_members (user_id);
create index if not exists message_reads_user_idx on public.message_reads (user_id);

create or replace function public.is_chat_member(target_chat uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.chat_members
    where chat_id = target_chat
      and user_id = auth.uid()
  );
$$;

create or replace function public.is_chat_admin(target_chat uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.chat_members
    where chat_id = target_chat
      and user_id = auth.uid()
      and role in ('owner', 'admin')
  );
$$;

revoke all on function public.is_chat_member(uuid) from public;
revoke all on function public.is_chat_admin(uuid) from public;
grant execute on function public.is_chat_member(uuid) to authenticated;
grant execute on function public.is_chat_admin(uuid) to authenticated;

alter table public.profiles enable row level security;
alter table public.chats enable row level security;
alter table public.chat_members enable row level security;
alter table public.messages enable row level security;

drop policy if exists "profiles are public" on public.profiles;
create policy "profiles are public"
  on public.profiles for select
  using (true);

drop policy if exists "users insert own profile" on public.profiles;
create policy "users insert own profile"
  on public.profiles for insert to authenticated
  with check (auth.uid() = id);

drop policy if exists "users update own profile" on public.profiles;
create policy "users update own profile"
  on public.profiles for update to authenticated
  using (auth.uid() = id)
  with check (auth.uid() = id);

drop policy if exists "members view chats" on public.chats;
create policy "members view chats"
  on public.chats for select to authenticated
  using (public.is_chat_member(id) or created_by = auth.uid());

drop policy if exists "users create chats" on public.chats;
create policy "users create chats"
  on public.chats for insert to authenticated
  with check (created_by = auth.uid());

drop policy if exists "owners update chats" on public.chats;
create policy "owners update chats"
  on public.chats for update to authenticated
  using (created_by = auth.uid())
  with check (created_by = auth.uid());

drop policy if exists "owners delete chats" on public.chats;
create policy "owners delete chats"
  on public.chats for delete to authenticated
  using (created_by = auth.uid());

drop policy if exists "members view membership" on public.chat_members;
create policy "members view membership"
  on public.chat_members for select to authenticated
  using (public.is_chat_member(chat_id));

drop policy if exists "users add themselves or owners add others" on public.chat_members;
create policy "users add themselves or owners add others"
  on public.chat_members for insert to authenticated
  with check (
    (
      user_id = auth.uid()
      and exists (
        select 1 from public.chats c
        where c.id = chat_id and c.created_by = auth.uid()
      )
    )
    or public.is_chat_admin(chat_id)
  );

drop policy if exists "admins update member roles" on public.chat_members;
create policy "admins update member roles"
  on public.chat_members for update to authenticated
  using (public.is_chat_admin(chat_id))
  with check (public.is_chat_admin(chat_id));

drop policy if exists "users leave or owners remove members" on public.chat_members;
create policy "users leave or owners remove members"
  on public.chat_members for delete to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1 from public.chats c
      where c.id = chat_id and c.created_by = auth.uid()
    )
  );

drop policy if exists "members read messages" on public.messages;
create policy "members read messages"
  on public.messages for select to authenticated
  using (public.is_chat_member(chat_id));

drop policy if exists "members send messages" on public.messages;
create policy "members send messages"
  on public.messages for insert to authenticated
  with check (
    sender_id = auth.uid()
    and public.is_chat_member(chat_id)
  );

drop policy if exists "senders edit own messages" on public.messages;
create policy "senders edit own messages"
  on public.messages for update to authenticated
  using (sender_id = auth.uid())
  with check (sender_id = auth.uid());

drop policy if exists "senders delete own messages" on public.messages;
create policy "senders delete own messages"
  on public.messages for delete to authenticated
  using (sender_id = auth.uid());

alter table public.message_reads enable row level security;

drop policy if exists "members read receipts" on public.message_reads;
create policy "members read receipts"
  on public.message_reads for select to authenticated
  using (
    exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_chat_member(m.chat_id)
    )
  );

drop policy if exists "users mark messages read" on public.message_reads;
create policy "users mark messages read"
  on public.message_reads for insert to authenticated
  with check (
    user_id = auth.uid()
    and exists (
      select 1 from public.messages m
      where m.id = message_id and public.is_chat_member(m.chat_id)
    )
  );

drop policy if exists "users update their read receipts" on public.message_reads;
create policy "users update their read receipts"
  on public.message_reads for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'media',
  'media',
  true,
  52428800,
  array[
    'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/svg+xml',
    'video/mp4', 'video/webm',
    'audio/mpeg', 'audio/ogg', 'audio/wav',
    'application/pdf', 'text/plain'
  ]
)
on conflict (id) do update set public = excluded.public;

drop policy if exists "media public read" on storage.objects;
create policy "media public read"
  on storage.objects for select
  using (bucket_id = 'media');

drop policy if exists "media authenticated upload" on storage.objects;
create policy "media authenticated upload"
  on storage.objects for insert to authenticated
  with check (bucket_id = 'media');

drop policy if exists "media owner update" on storage.objects;
create policy "media owner update"
  on storage.objects for update to authenticated
  using (bucket_id = 'media' and owner = auth.uid());

drop policy if exists "media owner delete" on storage.objects;
create policy "media owner delete"
  on storage.objects for delete to authenticated
  using (bucket_id = 'media' and owner = auth.uid());

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(coalesce(new.email, 'user'), '@', 1))
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

alter table public.messages replica identity full;

do $$
begin
  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;

  if not exists (
    select 1
    from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'chat_members'
  ) then
    alter publication supabase_realtime add table public.chat_members;
  end if;
end $$;

grant usage on schema public to anon, authenticated;

grant select, insert, update on public.profiles to authenticated;
grant select, insert, update, delete on public.chats to authenticated;
grant select, insert, update, delete on public.chat_members to authenticated;
grant select, insert, update, delete on public.messages to authenticated;
grant select, insert, update, delete on public.message_reads to authenticated;
