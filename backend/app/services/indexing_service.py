from app.services.embedding_service import embed_texts
from app.services.pdf_service import chunk_pages, extract_pages_from_pdf
from app.services.supabase_service import supabase

STORAGE_BUCKET = "academic-materials"
DB_INSERT_BATCH_SIZE = 50


def clear_document_index(document_id: str) -> None:
    """Remove all stored chunks for a document and mark it as not indexed."""
    supabase.table("document_chunks").delete().eq("document_id", document_id).execute()
    supabase.table("documents").update({"is_indexed": False}).eq("id", document_id).execute()


def index_document(document_id: str) -> dict:
    """Download an approved PDF, extract & chunk text, embed chunks, and store in pgvector."""
    doc_res = (
        supabase.table("documents")
        .select("id, title, file_path, status")
        .eq("id", document_id)
        .execute()
    )
    if not doc_res.data:
        raise ValueError("Document not found.")

    doc = doc_res.data[0]
    if doc["status"] != "approved":
        raise ValueError("Only approved documents can be indexed for AI retrieval.")

    # 1. Download raw PDF bytes from Supabase Storage
    pdf_bytes = supabase.storage.from_(STORAGE_BUCKET).download(doc["file_path"])
    if not pdf_bytes:
        raise ValueError("Failed to download PDF bytes from Supabase Storage.")

    # 2. Extract text page-by-page
    pages = extract_pages_from_pdf(pdf_bytes)
    if not pages:
        raise ValueError(
            "No selectable text was found in this PDF. Scanned image-only PDFs require OCR and are not supported yet."
        )

    # 3. Split pages into overlapping chunks
    chunks = chunk_pages(pages)
    if not chunks:
        raise ValueError("Could not generate any text chunks from this PDF.")

    # 4. Generate 768-dim vector embeddings via Gemini API
    chunk_texts = [c["content"] for c in chunks]
    vectors = embed_texts(chunk_texts, task_type="RETRIEVAL_DOCUMENT")

    if len(vectors) != len(chunks):
        raise ValueError("Mismatch between chunk count and embedding count.")

    # 5. Clear old chunks first (makes re-indexing safe and prevents duplicates)
    supabase.table("document_chunks").delete().eq("document_id", document_id).execute()

    # 6. Insert new chunks + embeddings into Supabase pgvector in batches
    rows = [
        {
            "document_id": document_id,
            "page_number": chunk["page_number"],
            "chunk_index": chunk["chunk_index"],
            "content": chunk["content"],
            "embedding": vector,
        }
        for chunk, vector in zip(chunks, vectors)
    ]

    for i in range(0, len(rows), DB_INSERT_BATCH_SIZE):
        batch = rows[i : i + DB_INSERT_BATCH_SIZE]
        supabase.table("document_chunks").insert(batch).execute()

    # 7. Mark document as indexed
    supabase.table("documents").update({"is_indexed": True}).eq("id", document_id).execute()

    return {
        "document_id": document_id,
        "title": doc["title"],
        "pages_extracted": len(pages),
        "chunks_created": len(rows),
        "is_indexed": True,
    }
