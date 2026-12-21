import re
import pymupdf


def clean_text(text: str) -> str:
    """Remove null bytes and normalize extra whitespace."""
    text = text.replace("\x00", " ")
    text = re.sub(r"\r\n?", "\n", text)
    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def extract_pages_from_pdf(pdf_bytes: bytes) -> list[dict]:
    """Extract selectable text page-by-page from PDF bytes."""
    pages: list[dict] = []

    with pymupdf.open(stream=pdf_bytes, filetype="pdf") as pdf_doc:
        for page_idx, page in enumerate(pdf_doc, start=1):
            raw_text = page.get_text("text") or ""
            cleaned = clean_text(raw_text)
            if cleaned:
                pages.append(
                    {
                        "page_number": page_idx,
                        "text": cleaned,
                    }
                )

    return pages


def chunk_pages(
    pages: list[dict],
    chunk_size: int = 800,
    chunk_overlap: int = 150,
) -> list[dict]:
    """Split extracted pages into overlapping text chunks with page metadata."""
    chunks: list[dict] = []
    global_chunk_index = 0

    for page in pages:
        text = page["text"]
        page_number = page["page_number"]
        start = 0
        text_length = len(text)

        while start < text_length:
            end = min(start + chunk_size, text_length)

            # Avoid cutting a word in half if we're not at the end of the page
            if end < text_length:
                last_space = text.rfind(" ", start + int(chunk_size * 0.6), end)
                if last_space != -1:
                    end = last_space

            piece = text[start:end].strip()
            if piece:
                chunks.append(
                    {
                        "page_number": page_number,
                        "chunk_index": global_chunk_index,
                        "content": piece,
                    }
                )
                global_chunk_index += 1

            if end >= text_length:
                break

            start = max(end - chunk_overlap, start + 1)

    return chunks
