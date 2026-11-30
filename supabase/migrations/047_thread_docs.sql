-- =============================================================
-- Thread docs: a per-thread archive of important files (images, PDF,
-- Office, text). Files live in the PRIVATE bucket `thread-docs` at
-- <threadId>/<uuid>.<ext>. The server hands out signed upload / read URLs,
-- so clients get no storage.objects policies. Rows are written only by the
-- service role (tRPC); group members may read them.
-- Not in the realtime publication (DELETE events can't be filtered by
-- thread): live updates ride on the doc_added / doc_removed system messages.
-- =============================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'thread-docs', 'thread-docs', false, 26214400, -- 25 MB
  array[
    'image/jpeg', 'image/png', 'image/gif', 'image/webp',
    'application/pdf',
    'application/msword',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.ms-excel',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    'application/vnd.ms-powerpoint',
    'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    'text/plain', 'text/csv',
    'application/zip'
  ]
)
on conflict (id) do nothing;

create table if not exists thread_docs (
  id            uuid primary key default gen_random_uuid(),
  thread_id     uuid not null references threads(id) on delete cascade,
  name          text not null check (char_length(btrim(name)) between 1 and 200),
  original_name text not null,
  storage_path  text not null unique,
  mime_type     text not null,
  size_bytes    bigint not null check (size_bytes >= 0),
  width         int,
  height        int,
  uploaded_by   uuid references profiles(id) on delete set null,
  created_at    timestamptz not null default now()
);

create index if not exists idx_thread_docs_thread on thread_docs(thread_id, created_at desc);

alter table thread_docs enable row level security;

drop policy if exists "thread_docs: read if group member" on thread_docs;
create policy "thread_docs: read if group member"
  on thread_docs for select
  using (thread_id in (select my_thread_ids()));

-- To verify:
--   select id, public, file_size_limit from storage.buckets where id = 'thread-docs';
--   select count(*) from thread_docs;
