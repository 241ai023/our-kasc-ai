from fastapi import APIRouter, Depends, HTTPException, status
from app.core.security import get_current_user, require_roles
from app.schemas.user import RoleUpdateRequest, UserProfile
from app.services.supabase_service import supabase

router = APIRouter(prefix="/api/auth", tags=["Authentication & Users"])


@router.get("/me", response_model=UserProfile)
def get_my_profile(current_user: dict = Depends(get_current_user)):
    """Return the profile of the currently logged-in user."""
    return current_user


@router.get("/users", response_model=list[UserProfile])
def list_all_users(
    current_user: dict = Depends(require_roles(["admin"])),
):
    """Admin-only: Return all registered user profiles."""
    response = (
        supabase.table("profiles")
        .select("id, full_name, email, role, created_at")
        .order("created_at", desc=True)
        .execute()
    )
    return response.data or []


@router.patch("/users/{user_id}/role", response_model=UserProfile)
def update_user_role(
    user_id: str,
    payload: RoleUpdateRequest,
    current_user: dict = Depends(require_roles(["admin"])),
):
    """Admin-only: Update a user's role (student, faculty, or admin)."""
    if user_id == current_user["id"] and payload.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="You cannot remove your own admin role.",
        )

    response = (
        supabase.table("profiles")
        .update({"role": payload.role})
        .eq("id", user_id)
        .execute()
    )

    if not response.data:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="User not found.",
        )

    return response.data[0]
