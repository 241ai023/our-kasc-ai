from typing import Literal
from pydantic import BaseModel, Field

LearningMode = Literal["qa", "simplify", "summarize", "define", "translate"]


class AskRequest(BaseModel):
    mode: LearningMode = "qa"
    question: str = Field(default="", max_length=2000)
    document_id: str | None = None
    subject_id: str | None = None
    target_language: str | None = Field(default=None, max_length=50)
    top_k: int = Field(default=5, ge=1, le=10)


class SourceCitation(BaseModel):
    document_id: str
    document_title: str
    subject_code: str
    subject_name: str
    page_number: int
    similarity: float
    excerpt: str


class AskResponse(BaseModel):
    id: str
    mode: LearningMode
    question: str
    answer: str
    grounded: bool
    sources: list[SourceCitation]
    response_time_ms: int | None = None
    created_at: str


class ChatMessageResponse(BaseModel):
    id: str
    document_id: str | None = None
    subject_id: str | None = None
    mode: LearningMode
    question: str
    answer: str
    sources: list[SourceCitation] = []
    created_at: str
