import math
from google import genai
from google.genai import types
from app.core.config import settings

EMBEDDING_DIMENSIONS = 768
EMBEDDING_BATCH_SIZE = 20

_genai_client: genai.Client | None = None


def get_genai_client() -> genai.Client:
    global _genai_client
    if _genai_client is None:
        if not settings.GEMINI_API_KEY:
            raise ValueError(
                "GEMINI_API_KEY is not set. Add it to backend/.env and restart FastAPI."
            )
        _genai_client = genai.Client(api_key=settings.GEMINI_API_KEY)
    return _genai_client


def normalize_vector(values: list[float]) -> list[float]:
    """L2-normalize truncated 768-dim embeddings for accurate cosine similarity."""
    norm = math.sqrt(sum(v * v for v in values))
    if norm == 0:
        return values
    return [v / norm for v in values]


def embed_texts(
    texts: list[str],
    task_type: str = "RETRIEVAL_DOCUMENT",
) -> list[list[float]]:
    """Generate 768-dim normalized embeddings for a list of text chunks."""
    if not texts:
        return []

    client = get_genai_client()
    all_vectors: list[list[float]] = []

    for i in range(0, len(texts), EMBEDDING_BATCH_SIZE):
        batch = texts[i : i + EMBEDDING_BATCH_SIZE]
        response = client.models.embed_content(
            model=settings.GEMINI_EMBEDDING_MODEL,
            contents=batch,
            config=types.EmbedContentConfig(
                task_type=task_type,
                output_dimensionality=EMBEDDING_DIMENSIONS,
            ),
        )

        for emb in response.embeddings:
            all_vectors.append(normalize_vector(list(emb.values)))

    return all_vectors


def embed_query(query: str) -> list[float]:
    """Generate a single 768-dim normalized embedding for a student's question."""
    vectors = embed_texts([query], task_type="RETRIEVAL_QUERY")
    return vectors[0]
