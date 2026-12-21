from typing import Literal
from pydantic import BaseModel, Field

DocumentStatus = Literal["pending", "approved", "rejected"]


class SubjectCreate(BaseModel):
    name: str = Field(..., min_length=2, max_length=120)
    code: str = Field(..., min_length=2, max_length=30)
    description: str = Field(default="", max_length=500)


class SubjectResponse(BaseModel):
    id: str
    name: str
    code: str
    description: str
    created_by: str | None = None
    created_at: str


class DocumentResponse(BaseModel):
    id: str
    title: str
    description: str
    subject_id: str
    subject_name: str = ""
    subject_code: str = ""
    uploaded_by: str
    uploader_name: str = ""
    file_name: str
    file_path: str
    file_size: int
    status: DocumentStatus
    rejection_reason: str | None = None
    is_indexed: bool
    reviewed_by: str | None = None
    reviewed_at: str | None = None
    created_at: str


class DocumentReviewRequest(BaseModel):
    status: Literal["approved", "rejected"]
    rejection_reason: str | None = Field(default=None, max_length=500)


class SignedUrlResponse(BaseModel):
    document_id: str
    title: str
    url: str
    expires_in: int
