from google.genai import types
from app.core.config import settings
from app.services.embedding_service import embed_query, get_genai_client
from app.services.supabase_service import supabase

DEFAULT_MATCH_THRESHOLD = 0.35
INSUFFICIENT_INFO_PHRASE = (
    "The approved academic materials do not contain enough information to answer this question."
)

SYSTEM_INSTRUCTIONS = {
    "qa": f"""You are OUR KASC AI, an academic learning assistant for undergraduate students.

Follow these strict rules:
1. Answer ONLY using the provided academic context excerpts. Do NOT use outside knowledge or invent facts.
2. If the provided context does not contain enough information, respond ONLY with:
   "{INSUFFICIENT_INFO_PHRASE}"
3. Keep explanations clear, structured, and student-friendly using bullet points where helpful.
4. Preserve important technical terminology accurately.
5. Reference the source page numbers inline when explaining facts, for example: (Page 2).""",

    "simplify": f"""You are OUR KASC AI, an academic tutor who simplifies difficult study material for undergraduate students.

Follow these strict rules:
1. Base your simplification ONLY on the provided academic context excerpts. Do NOT add outside facts.
2. If the provided context does not contain enough information, respond ONLY with:
   "{INSUFFICIENT_INFO_PHRASE}"
3. Rewrite the concepts in simple, plain English with short sentences and clear bullet points.
4. IMPORTANT: Preserve all key technical terms accurately in **bold** (do not replace technical terms with vague words; explain them simply right next to the term).
5. Cite source page numbers inline, for example: (Page 2).""",

    "summarize": f"""You are OUR KASC AI, an academic study assistant creating concise revision notes.

Follow these strict rules:
1. Summarize ONLY the provided academic context excerpts. Do NOT introduce outside information.
2. If the provided context is empty or unrelated to the requested topic, respond ONLY with:
   "{INSUFFICIENT_INFO_PHRASE}"
3. Organize the summary with:
   - **Overview** (2–3 sentences)
   - **Key Concepts & Points** (bullet list)
   - **Important Terms / Formulas** (if present in the context)
4. Preserve important technical terminology and cite page numbers inline, for example: (Page 1).""",

    "define": f"""You are OUR KASC AI, an academic glossary assistant for undergraduate students.

Follow these strict rules:
1. Define the requested technical term(s) ONLY using the provided academic context excerpts.
2. If the term is not explained in the provided context, respond ONLY with:
   "{INSUFFICIENT_INFO_PHRASE}"
3. Structure your response clearly:
   - **Term:** exact technical term
   - **Definition:** clear definition grounded in the notes
   - **In Context:** how it works or why it matters according to the document
4. Cite source page numbers inline, for example: (Page 2).""",

    "translate": f"""You are OUR KASC AI, a multilingual academic learning assistant.

Follow these strict rules:
1. Use ONLY the provided academic context excerpts. Do NOT add outside information.
2. If the provided context does not contain enough information, respond ONLY with:
   "{INSUFFICIENT_INFO_PHRASE}"
3. Translate the explanation clearly and naturally into the requested target language.
4. CRITICAL RULE: Preserve important English technical terms intact (for example, keep terms like **CPU Scheduling**, **Deadlock**, **Round Robin**, **Starvation**, **Turnaround Time** in English, or write the translated meaning alongside the exact English term in parentheses) so the student retains accurate exam terminology.
5. Keep source page references inline, for example: (Page 2).""",
}


def retrieve_relevant_chunks(
    query_text: str,
    document_id: str | None = None,
    subject_id: str | None = None,
    top_k: int = 5,
    match_threshold: float = DEFAULT_MATCH_THRESHOLD,
) -> list[dict]:
    """Embed the query and retrieve matching chunks from approved PDFs."""
    query_vector = embed_query(query_text)

    rpc_params = {
        "query_embedding": query_vector,
        "match_threshold": match_threshold,
        "match_count": top_k,
        "filter_document_id": document_id,
        "filter_subject_id": subject_id,
    }

    response = supabase.rpc("match_document_chunks", rpc_params).execute()
    return response.data or []


def fetch_document_overview_chunks(
    document_id: str,
    max_chunks: int = 12,
) -> list[dict]:
    """Fetch ordered chunks directly from an approved PDF for full-document summaries or translations."""
    doc_res = (
        supabase.table("documents")
        .select("id, title, subject_id, status")
        .eq("id", document_id)
        .eq("status", "approved")
        .execute()
    )
    if not doc_res.data:
        return []

    doc = doc_res.data[0]
    subj_res = (
        supabase.table("subjects")
        .select("code, name")
        .eq("id", doc["subject_id"])
        .execute()
    )
    subj = subj_res.data[0] if subj_res.data else {"code": "", "name": ""}

    chunks_res = (
        supabase.table("document_chunks")
        .select("id, document_id, page_number, chunk_index, content")
        .eq("document_id", document_id)
        .order("chunk_index")
        .limit(max_chunks)
        .execute()
    )

    formatted: list[dict] = []
    for ch in chunks_res.data or []:
        formatted.append(
            {
                "chunk_id": ch["id"],
                "document_id": ch["document_id"],
                "document_title": doc["title"],
                "subject_code": subj["code"],
                "subject_name": subj["name"],
                "page_number": ch["page_number"],
                "chunk_index": ch["chunk_index"],
                "content": ch["content"],
                "similarity": 1.0,
            }
        )
    return formatted


def build_context_and_sources(chunks: list[dict]) -> tuple[str, list[dict]]:
    """Format retrieved chunks for the LLM prompt and build deduplicated UI citations."""
    context_blocks: list[str] = []
    sources: list[dict] = []
    seen_pages: set[tuple[str, int]] = set()

    for idx, chunk in enumerate(chunks, start=1):
        doc_id = chunk["document_id"]
        doc_title = chunk["document_title"]
        subject_code = chunk["subject_code"]
        subject_name = chunk["subject_name"]
        page_num = chunk["page_number"]
        content = chunk["content"]
        similarity = round(float(chunk.get("similarity", 0.0)), 4)

        context_blocks.append(
            f"[Excerpt {idx} | Document: {doc_title} ({subject_code}) | Page {page_num}]\n{content}"
        )

        page_key = (doc_id, page_num)
        if page_key not in seen_pages:
            seen_pages.add(page_key)
            excerpt = content[:220].strip()
            if len(content) > 220:
                excerpt += "..."
            sources.append(
                {
                    "document_id": doc_id,
                    "document_title": doc_title,
                    "subject_code": subject_code,
                    "subject_name": subject_name,
                    "page_number": page_num,
                    "similarity": similarity,
                    "excerpt": excerpt,
                }
            )

    return "\n\n---\n\n".join(context_blocks), sources


def is_refusal_response(answer_text: str) -> bool:
    """Detect when the LLM properly declined due to insufficient document evidence."""
    lowered = answer_text.lower()
    return (
        "do not contain enough information" in lowered
        or "does not contain enough information" in lowered
        or "not mentioned in the provided" in lowered
    )


def run_learning_assistant(
    mode: str,
    question: str,
    document_id: str | None = None,
    subject_id: str | None = None,
    target_language: str | None = None,
    top_k: int = 5,
) -> dict:
    """Run RAG for any of the 5 learning modes: qa, simplify, summarize, define, translate."""
    clean_query = question.strip()

    # For full-document summarize/translate with no specific topic, pull ordered chunks directly
    if mode in ("summarize", "translate") and not clean_query and document_id:
        chunks = fetch_document_overview_chunks(document_id=document_id, max_chunks=12)
    else:
        search_query = clean_query
        if mode == "define":
            search_query = f"definition and explanation of {clean_query}"
        chunks = retrieve_relevant_chunks(
            query_text=search_query,
            document_id=document_id,
            subject_id=subject_id,
            top_k=max(top_k, 8) if mode == "summarize" else top_k,
        )

    if not chunks:
        return {
            "answer": (
                "I could not find enough supporting information in the approved "
                "academic materials to answer this request. Try rephrasing or "
                "selecting a different approved document."
            ),
            "grounded": False,
            "sources": [],
        }

    context_text, sources = build_context_and_sources(chunks)

    if mode == "simplify":
        user_prompt = (
            f"ACADEMIC CONTEXT:\n{context_text}\n\n"
            f"TOPIC / PASSAGE TO SIMPLIFY:\n{clean_query}\n\n"
            "Explain and simplify this clearly while preserving technical terms in bold."
        )
    elif mode == "summarize":
        focus = clean_query or "the entire document"
        user_prompt = (
            f"ACADEMIC CONTEXT:\n{context_text}\n\n"
            f"SUMMARIZATION FOCUS:\n{focus}\n\n"
            "Create a clear, structured academic study summary based strictly on the context above."
        )
    elif mode == "define":
        user_prompt = (
            f"ACADEMIC CONTEXT:\n{context_text}\n\n"
            f"TECHNICAL TERM TO DEFINE:\n{clean_query}\n\n"
            "Define this technical term based strictly on the academic context above."
        )
    elif mode == "translate":
        lang = (target_language or "Tamil").strip()
        focus = clean_query or "the key concepts in this document"
        user_prompt = (
            f"ACADEMIC CONTEXT:\n{context_text}\n\n"
            f"TARGET LANGUAGE: {lang}\n"
            f"TOPIC / CONTENT TO TRANSLATE:\n{focus}\n\n"
            f"Provide a clear explanation in {lang} grounded strictly in the context above, "
            "while preserving important English technical terms accurately."
        )
    else:  # qa
        user_prompt = (
            f"ACADEMIC CONTEXT:\n{context_text}\n\n"
            f"STUDENT QUESTION:\n{clean_query}\n\n"
            "Answer the student's question based strictly on the academic context above."
        )

    client = get_genai_client()
    response = client.models.generate_content(
        model=settings.GEMINI_CHAT_MODEL,
        contents=user_prompt,
        config=types.GenerateContentConfig(
            system_instruction=SYSTEM_INSTRUCTIONS.get(mode, SYSTEM_INSTRUCTIONS["qa"]),
        ),
    )

    answer_text = (response.text or "").strip()
    if not answer_text:
        answer_text = "I was unable to generate a response from the retrieved context."

    # Hide irrelevant source cards when the LLM properly declines an out-of-scope query
    if is_refusal_response(answer_text):
        return {
            "answer": answer_text,
            "grounded": False,
            "sources": [],
        }

    return {
        "answer": answer_text,
        "grounded": True,
        "sources": sources,
    }
