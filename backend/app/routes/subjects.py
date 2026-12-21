from fastapi import APIRouter, Depends, HTTPException, status
from app.core.security import get_current_user, require_roles
from app.schemas.material import SubjectCreate, SubjectResponse
from app.services.supabase_service import supabase

router = APIRouter(prefix="/api/subjects", tags=["Subjects"])


@router.get("", response_model=list[SubjectResponse])
def list_subjects(current_user: dict = Depends(get_current_user)):
    """Any authenticated user can view all subjects."""
    response = (
        supabase.table("subjects")
        .select("id, name, code, description, created_by, created_at")
        .order("code")
        .execute()
    )
    return response.data or []


@router.post("", response_model=SubjectResponse, status_code=status.HTTP_201_CREATED)
def create_subject(
    payload: SubjectCreate,
    current_user: dict = Depends(require_roles(["admin"])),
):
    """Admin-only: Create a new academic subject."""
    clean_code = payload.code.strip().upper()
    clean_name = payload.name.strip()
    clean_description = payload.description.strip()

    # Check if the subject code already exists
    existing = (
        supabase.table("subjects")
        .select("id")
        .eq("code", clean_code)
        .execute()
    )
    if existing.data:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Subject with code '{clean_code}' already exists.",
        )

    response = (
        supabase.table("subjects")
        .insert(
            {
                "name": clean_name,
                "code": clean_code,
                "description": clean_description,
                "created_by": current_user["id"],
            }
        )
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Failed to create subject.",
        )

    return response.data[0]


@router.delete("/{subject_id}")
def delete_subject(
    subject_id: str,
    current_user: dict = Depends(require_roles(["admin"])),
):
    """Admin-only: Delete a subject if no documents are attached to it."""
    linked_docs = (
        supabase.table("documents")
        .select("id")
        .eq("subject_id", subject_id)
        .limit(1)
        .execute()
    )
    if linked_docs.data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot delete this subject because documents are still linked to it.",
        )

    response = (
        supabase.table("subjects")
        .delete()
        .eq("id", subject_id)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Subject not found.",
        )

    return {"message": "Subject deleted successfully."}
