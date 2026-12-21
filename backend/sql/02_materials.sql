-- 1. Create the subjects table
create table if not exists public.subjects (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  code text not null unique,
  description text not null default '',
  created_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

-- 2. Create the documents table
create table if not exists public.documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  description text not null default '',
  subject_id uuid not null references public.subjects(id) on delete restrict,
  uploaded_by uuid not null references public.profiles(id) on delete cascade,
  file_name text not null,
  file_path text not null unique,
  file_size bigint not null default 0,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  rejection_reason text,
  is_indexed boolean not null default false,
  reviewed_by uuid references public.profiles(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now()
);

-- 3. Add indexes for faster filtering by subject, status, and uploader
create index if not exists idx_documents_subject_id on public.documents(subject_id);
create index if not exists idx_documents_status on public.documents(status);
create index if not exists idx_documents_uploaded_by on public.documents(uploaded_by);

-- 4. Enable Row Level Security (RLS)
alter table public.subjects enable row level security;
alter table public.documents enable row level security;

-- 5. Defense-in-depth read policies (all writes go through FastAPI)
drop policy if exists "Authenticated users can view subjects" on public.subjects;
create policy "Authenticated users can view subjects"
  on public.subjects
  for select
  to authenticated
  using (true);

drop policy if exists "Authenticated users can view approved documents" on public.documents;
create policy "Authenticated users can view approved documents"
  on public.documents
  for select
  to authenticated
  using (status = 'approved' or uploaded_by = auth.uid());
