# OUR KASC AI — An AI-Powered Smart Academic Learning Assistant

OUR KASC AI is a role-based academic learning platform that connects **Students**, **Faculty**, and **Administrators** in a centralized workspace. Faculty upload course PDFs, Administrators review and approve materials (triggering automatic vector indexing), and Students study approved resources using a **Retrieval-Augmented Generation (RAG)** AI assistant that grounds answers in course documents with page-level citations.

---

## Core Features

### 1. Role-Based User Management
- Registration, login, and JWT authentication via Supabase Auth.
- Role-Based Access Control (RBAC) enforced in both FastAPI (`401`/`403`) and React protected routes.
- Dedicated dashboards for **Student**, **Faculty**, and **Administrator** roles.

### 2. Academic Material Management
- Subject creation and organization by Administrators.
- Faculty PDF uploads with file-type and magic-byte (`%PDF`) validation into private Supabase Storage.
- Administrator approval/rejection workflow with feedback reasons and temporary signed URLs for secure PDF viewing.
- Students can access only **approved** academic materials.

### 3. Document Intelligence & RAG Pipeline
- Automatic page-by-page PDF text extraction (`PyMuPDF`) preserving page numbers.
- Overlapping text chunking (800 characters with 150-character overlap).
- 768-dimensional normalized vector embeddings (`gemini-embedding-001`) stored in Supabase `pgvector` with an HNSW cosine-similarity index.
- Strict database-level filtering (`status = 'approved'`) inside `match_document_chunks`.

### 4. AI Learning Assistant Modes
- **Q&A:** Document-grounded question answering with inline and card-based page citations.
- **Simplify:** Plain-English explanations that keep technical terminology bold and intact.
- **Summarize:** Structured study summaries for a full PDF or specific topic.
- **Define Term:** Context-grounded definitions of technical terms from the notes.
- **Translate:** Multilingual explanations (Tamil, Hindi, Malayalam, Telugu, Kannada, French, Spanish) while preserving English technical terms.
- **Scope Options:** Study a single PDF or search across an entire subject / all approved materials.

---

## Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React, Vite, Tailwind CSS, React Router, `react-markdown`, `@supabase/supabase-js` |
| **Backend** | Python, FastAPI, Uvicorn, Pydantic, `PyMuPDF`, `google-genai` |
| **Database & Storage** | Supabase (PostgreSQL, `pgvector`, Authentication, Private Storage, RLS) |
| **AI Models** | Google Gemini API (`gemini-embedding-001` for embeddings, configurable Gemini chat model) |

---

## Project Structure

```text
our-kasc-ai/
├── backend/
│   ├── app/
│   │   ├── core/          # config.py, security.py (JWT & RBAC)
│   │   ├── routes/        # auth.py, subjects.py, documents.py, ai.py
│   │   ├── schemas/       # user.py, material.py, ai.py
│   │   ├── services/      # supabase_service.py, pdf_service.py, embedding_service.py, indexing_service.py, rag_service.py
│   │   └── main.py
│   ├── sql/               # 01_profiles.sql, 02_materials.sql, 03_rag_vectors.sql
│   ├── evaluate_rag.py    # Automated security & RAG evaluation benchmark
│   ├── .env.example
│   └── requirements.txt
└── frontend/
    ├── src/
    │   ├── components/    # Navbar.jsx, ProtectedRoute.jsx, AiChatPanel.jsx
    │   ├── context/       # AuthContext.jsx
    │   ├── pages/         # Login.jsx, Register.jsx, StudentDashboard.jsx, FacultyDashboard.jsx, AdminDashboard.jsx
    │   └── services/      # supabaseClient.js, api.js
    ├── .env.example
    └── package.json
```
