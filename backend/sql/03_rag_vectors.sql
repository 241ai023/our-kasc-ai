-- 1. Enable the pgvector extension for storing and searching embeddings
create extension if not exists vector;

-- 2. Create the document_chunks table (stores PDF text chunks + 768-dim embeddings)
create table if not exists public.document_chunks (
  id uuid primary key default gen_random_uuid(),
  document_id uuid not null references public.documents(id) on delete cascade,
  page_number int not null,
  chunk_index int not null,
  content text not null,
  embedding vector(768) not null,
  created_at timestamptz not null default now()
);

-- Indexes for fast document lookups and fast vector similarity search
create index if not exists idx_document_chunks_document_id
  on public.document_chunks(document_id);

create index if not exists idx_document_chunks_embedding
  on public.document_chunks
  using hnsw (embedding vector_cosine_ops);

-- 3. Create the chat_messages table (stores student Q&A and AI learning interactions)
create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  document_id uuid references public.documents(id) on delete set null,
  subject_id uuid references public.subjects(id) on delete set null,
  mode text not null default 'qa' check (mode in ('qa', 'simplify', 'summarize', 'define', 'translate')),
  question text not null,
  answer text not null,
  sources jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_user_id
  on public.chat_messages(user_id);

-- 4. Enable Row Level Security (RLS)
alter table public.document_chunks enable row level security;
alter table public.chat_messages enable row level security;

-- Students can only read their own chat history (all writes go through FastAPI)
drop policy if exists "Users can view own chat messages" on public.chat_messages;
create policy "Users can view own chat messages"
  on public.chat_messages
  for select
  to authenticated
  using (auth.uid() = user_id);

-- 5. Create the semantic similarity search function (strictly approved documents only)
create or replace function public.match_document_chunks(
  query_embedding vector(768),
  match_threshold float default 0.3,
  match_count int default 5,
  filter_document_id uuid default null,
  filter_subject_id uuid default null
)
returns table (
  chunk_id uuid,
  document_id uuid,
  document_title text,
  subject_code text,
  subject_name text,
  page_number int,
  chunk_index int,
  content text,
  similarity float
)
language sql
stable
as $$
  select
    dc.id as chunk_id,
    dc.document_id,
    d.title as document_title,
    s.code as subject_code,
    s.name as subject_name,
    dc.page_number,
    dc.chunk_index,
    dc.content,
    1 - (dc.embedding <=> query_embedding) as similarity
  from public.document_chunks dc
  join public.documents d on d.id = dc.document_id
  join public.subjects s on s.id = d.subject_id
  where d.status = 'approved'
    and (filter_document_id is null or dc.document_id = filter_document_id)
    and (filter_subject_id is null or d.subject_id = filter_subject_id)
    and 1 - (dc.embedding <=> query_embedding) >= match_threshold
  order by dc.embedding <=> query_embedding asc
  limit match_count;
$$;
