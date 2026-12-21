import logging
import re
import uuid
from datetime import datetime, timezone
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from app.core.security import get_current_user, require_roles
from app.schemas.material import (
    DocumentResponse,
    DocumentReviewRequest,
    SignedUrlResponse,
)
from app.services.indexing_service import clear_document_index, index_document
from app.services.supabase_service import supabase

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/documents", tags=["Documents"])

STORAGE_BUCKET = "academic-materials"
MAX_FILE_SIZE_BYTES = 20 * 1024 * 1024  # 20 MB


def sanitize_filename(filename: str) -> str:
    """Keep only safe characters in uploaded filenames."""
    base_name = filename.split("/")[-1].split("\\")[-1]
    safe = re.sub(r"[^A-Za-z0-9._-]", "_", base_name)
    return safe or "document.pdf"


def enrich_documents(docs: list[dict]) -> list[dict]:
    """Attach subject name/code and uploader name to each document record."""
    if not docs:
        return []

    subject_ids = list({d["subject_id"] for d in docs if d.get("subject_id")})
    uploader_ids = list({d["uploaded_by"] for d in docs if d.get("uploaded_by")})

    subjects_map = {}
    if subject_ids:
        subj_res = (
            supabase.table("subjects")
            .select("id, name, code")
            .in_("id", subject_ids)
            .execute()
        )
        subjects_map = {s["id"]: s for s in (subj_res.data or [])}

    profiles_map = {}
    if uploader_ids:
        prof_res = (
            supabase.table("profiles")
            .select("id, full_name, email")
            .in_("id", uploader_ids)
            .execute()
        )
        profiles_map = {p["id"]: p for p in (prof_res.data or [])}

    enriched = []
    for doc in docs:
        subj = subjects_map.get(doc["subject_id"], {})
        prof = profiles_map.get(doc["uploaded_by"], {})
        enriched.append(
            {
                **doc,
                "subject_name": subj.get("name", ""),
                "subject_code": subj.get("code", ""),
                "uploader_name": prof.get("full_name") or prof.get("email") or "",
            }
        )
    return enriched


@router.post("/upload", response_model=DocumentResponse, status_code=status.HTTP_201_CREATED)
async def upload_document(
    title: str = Form(...),
    description: str = Form(""),
    subject_id: str = Form(...),
    file: UploadFile = File(...),
    current_user: dict = Depends(require_roles(["faculty", "admin"])),
):
    """Faculty/Admin: Upload a PDF to Supabase Storage and create a pending document record."""
    clean_title = title.strip()
    if len(clean_title) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Document title must be at least 2 characters long.",
        )

    subj_check = (
        supabase.table("subjects")
        .select("id")
        .eq("id", subject_id)
        .execute()
    )
    if not subj_check.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Selected subject does not exist.",
        )

    original_filename = file.filename or ""
    if not original_filename.lower().endswith(".pdf"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Only PDF files (.pdf) are allowed.",
        )

    file_bytes = await file.read()

    if len(file_bytes) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded PDF file is empty.",
        )

    if len(file_bytes) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="PDF file exceeds the 20 MB size limit.",
        )

    if not file_bytes.startswith(b"%PDF"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid PDF file content.",
        )

    safe_name = sanitize_filename(original_filename)
    storage_path = f"{subject_id}/{uuid.uuid4().hex}_{safe_name}"

    try:
        supabase.storage.from_(STORAGE_BUCKET).upload(
            path=storage_path,
            file=file_bytes,
            file_options={"content-type": "application/pdf"},
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to upload file to storage: {str(e)}",
        )

    try:
        insert_res = (
            supabase.table("documents")
            .insert(
                {
                    "title": clean_title,
                    "description": description.strip(),
                    "subject_id": subject_id,
                    "uploaded_by": current_user["id"],
                    "file_name": original_filename,
                    "file_path": storage_path,
                    "file_size": len(file_bytes),
                    "status": "pending",
                }
            )
            .execute()
        )
    except Exception as e:
        supabase.storage.from_(STORAGE_BUCKET).remove([storage_path])
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to save document metadata: {str(e)}",
        )

    return enrich_documents(insert_res.data)[0]


@router.get("", response_model=list[DocumentResponse])
def list_documents(
    subject_id: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    current_user: dict = Depends(get_current_user),
):
    """
    Role-aware document listing:
    - Student: Only approved documents.
    - Faculty: Their own uploaded documents (all statuses).
    - Admin: All documents across all faculty and statuses.
    """
    query = supabase.table("documents").select("*")
    role = current_user["role"]

    if role == "student":
        query = query.eq("status", "approved")
    elif role == "faculty":
        query = query.eq("uploaded_by", current_user["id"])
        if status_filter in ("pending", "approved", "rejected"):
            query = query.eq("status", status_filter)
    elif role == "admin":
        if status_filter in ("pending", "approved", "rejected"):
            query = query.eq("status", status_filter)

    if subject_id:
        query = query.eq("subject_id", subject_id)

    response = query.order("created_at", desc=True).execute()
    return enrich_documents(response.data or [])


@router.patch("/{document_id}/review", response_model=DocumentResponse)
def review_document(
    document_id: str,
    payload: DocumentReviewRequest,
    current_user: dict = Depends(require_roles(["admin"])),
):
    """Admin-only: Approve (and auto-index) or reject an uploaded document."""
    if payload.status == "rejected" and not (payload.rejection_reason or "").strip():
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a rejection reason when rejecting a document.",
        )

    update_data = {
        "status": payload.status,
        "rejection_reason": (
            payload.rejection_reason.strip() if payload.status == "rejected" else None
        ),
        "reviewed_by": current_user["id"],
        "reviewed_at": datetime.now(timezone.utc).isoformat(),
    }

    response = (
        supabase.table("documents")
        .update(update_data)
        .eq("id", document_id)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    # Trigger or clear RAG vector indexing based on review outcome
    if payload.status == "approved":
        try:
            index_document(document_id)
        except Exception as e:
            logger.error("Auto-indexing failed for document %s: %s", document_id, e)
    else:
        try:
            clear_document_index(document_id)
        except Exception as e:
            logger.error("Failed to clear index for document %s: %s", document_id, e)

    refreshed = (
        supabase.table("documents")
        .select("*")
        .eq("id", document_id)
        .execute()
    )
    return enrich_documents(refreshed.data)[0]


@router.post("/{document_id}/index")
def trigger_document_indexing(
    document_id: str,
    current_user: dict = Depends(require_roles(["admin"])),
):
    """Admin-only: Manually index or re-index an approved PDF into pgvector."""
    try:
        result = index_document(document_id)
        return result
    except ValueError as e:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(e),
        )
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Indexing failed: {str(e)}",
        )


@router.get("/{document_id}/view-url", response_model=SignedUrlResponse)
def get_document_view_url(
    document_id: str,
    current_user: dict = Depends(get_current_user),
):
    """Generate a temporary 1-hour signed URL to view or download a PDF."""
    doc_res = (
        supabase.table("documents")
        .select("id, title, file_path, status, uploaded_by")
        .eq("id", document_id)
        .execute()
    )
    if not doc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    doc = doc_res.data[0]
    role = current_user["role"]

    if role == "student" and doc["status"] != "approved":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Students can only view approved documents.",
        )
    if (
        role == "faculty"
        and doc["uploaded_by"] != current_user["id"]
        and doc["status"] != "approved"
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have permission to view this document.",
        )

    expires_in = 3600  # 1 hour
    try:
        signed = supabase.storage.from_(STORAGE_BUCKET).create_signed_url(
            doc["file_path"], expires_in
        )
        signed_url = signed.get("signedURL") or signed.get("signedUrl")
        if not signed_url:
            raise ValueError("Supabase did not return a signed URL.")
    except Exception as e:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to generate view link: {str(e)}",
        )

    return {
        "document_id": doc["id"],
        "title": doc["title"],
        "url": signed_url,
        "expires_in": expires_in,
    }


@router.delete("/{document_id}")
def delete_document(
    document_id: str,
    current_user: dict = Depends(require_roles(["faculty", "admin"])),
):
    """Faculty can delete their own uploads; Admin can delete any document."""
    doc_res = (
        supabase.table("documents")
        .select("id, file_path, uploaded_by")
        .eq("id", document_id)
        .execute()
    )
    if not doc_res.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )

    doc = doc_res.data[0]

    if current_user["role"] == "faculty" and doc["uploaded_by"] != current_user["id"]:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You can only delete documents that you uploaded.",
        )

    try:
        supabase.storage.from_(STORAGE_BUCKET).remove([doc["file_path"]])
    except Exception:
        pass

    supabase.table("documents").delete().eq("id", document_id).execute()
    return {"message": "Document deleted successfully."}
