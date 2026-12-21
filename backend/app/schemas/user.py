from typing import Literal
from pydantic import BaseModel

RoleType = Literal["student", "faculty", "admin"]


class UserProfile(BaseModel):
    id: str
    full_name: str
    email: str
    role: RoleType
    created_at: str


class RoleUpdateRequest(BaseModel):
    role: RoleType
