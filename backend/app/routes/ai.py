import time
from fastapi import APIRouter, Depends, HTTPException, Query, status
from app.core.security import get_current_user
from app.schemas.ai import AskRequest, AskResponse, ChatMessageResponse
from app.services.rag_service import run_learning_assistant
from app.services.supabase_service import supabase

router = APIRouter(prefix="/api/ai", tags=["AI Learning Assistant"])


@router.post("/ask", response_model=AskResponse)
def ask_ai_question(
    payload: AskRequest,
    current_user: dict = Depends(get_current_user),
):
    """Run grounded AI learning assistance (qa, simplify, summarize, define, translate)."""
    mode = payload.mode
    question = payload.question.strip()
    target_language = (payload.target_language or "").strip()

    if mode in ("qa", "simplify", "define") and len(question) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a topic, question, or technical term.",
        )

    if mode == "translate" and not target_language:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please select a target language for translation.",
        )

    if mode in ("summarize", "translate") and not question and not payload.document_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please enter a topic when querying across multiple documents, or select a specific PDF.",
        )

    if payload.document_id:
        doc_res = (
            supabase.table("documents")
            .select("id, status, is_indexed")
            .eq("id", payload.document_id)
            .execute()
        )
        if not doc_res.data:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Selected document not found.",
            )
        doc = doc_res.data[0]
        if doc["status"] != "approved":
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="AI assistance is only available for approved documents.",
            )
        if not doc["is_indexed"]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="This document has not been indexed yet. Ask an Admin to re-index it.",
            )

    start_time = time.perf_counter()
    try:
        rag_result = run_learning_assistant(
            mode=mode,
            question=question,
            document_id=payload.document_id,
            subject_id=payload.subject_id,
            target_language=target_language or None,
            top_k=payload.top_k,
        )
    except Exception as e:
        err_msg = str(e)
        if "429" in err_msg or "RESOURCE_EXHAUSTED" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail="AI rate limit reached on the free tier. Please wait 20–30 seconds and try again.",
            )
        if "503" in err_msg or "UNAVAILABLE" in err_msg:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The AI service is temporarily busy. Please try again in a few seconds.",
            )
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"AI generation failed: {err_msg}",
        )

    elapsed_ms = int((time.perf_counter() - start_time) * 1000)

    if mode == "summarize" and not question:
        saved_question = "Summarize this document"
    elif mode == "translate":
        saved_question = (
            f"Translate to {target_language}: {question}"
            if question
            else f"Translate document overview to {target_language}"
        )
    else:
        saved_question = question

    insert_res = (
        supabase.table("chat_messages")
        .insert(
            {
                "user_id": current_user["id"],
                "document_id": payload.document_id,
                "subject_id": payload.subject_id,
                "mode": mode,
                "question": saved_question,
                "answer": rag_result["answer"],
                "sources": rag_result["sources"],
            }
        )
        .execute()
    )

    saved = insert_res.data[0]
    return {
        "id": saved["id"],
        "mode": saved["mode"],
        "question": saved["question"],
        "answer": saved["answer"],
        "grounded": rag_result["grounded"],
        "sources": saved["sources"] or [],
        "response_time_ms": elapsed_ms,
        "created_at": saved["created_at"],
    }


@router.get("/history", response_model=list[ChatMessageResponse])
def get_chat_history(
    document_id: str | None = Query(default=None),
    subject_id: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    current_user: dict = Depends(get_current_user),
):
    """Return the logged-in user's recent AI chat messages."""
    query = (
        supabase.table("chat_messages")
        .select("id, document_id, subject_id, mode, question, answer, sources, created_at")
        .eq("user_id", current_user["id"])
    )

    if document_id:
        query = query.eq("document_id", document_id)
    if subject_id:
        query = query.eq("subject_id", subject_id)

    response = query.order("created_at", desc=True).limit(limit).execute()
    messages = response.data or []
    return list(reversed(messages))
