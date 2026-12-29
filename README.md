# CampusAI — RAG-Based Smart Campus Assistant with RBAC

CampusAI is a full-stack Smart Campus Assistant combining **Role-Based Access Control (RBAC)**, **department-level permissions**, **document ingestion**, and **Retrieval-Augmented Generation (RAG)** with source citations.

## Features

- **Authentication & Security:** Student registration, OAuth2 password login, Argon2 password hashing (`pwdlib`), and HS256 JWT authentication.
- **Role-Based & Department Access Control:** Three roles (`student`, `faculty`, `admin`) plus department-level access enforcement (`General` or matching department; Admins have cross-department access).
- **Admin Management:** View/filter users, create Faculty accounts, update user roles & departments, and activate/deactivate accounts.
- **Document Management:** Faculty and Admin users can upload campus documents (`.pdf`, `.txt`, `.md`), extract text, split into overlapping chunks, generate embeddings, and update or delete documents.
- **Role-Protected RAG Chatbot:** Filters documents by `role` and `department` **before** vector similarity search, generates grounded answers with source citations, persists conversation history, and handles unavailable information gracefully.
- **React + TypeScript Dashboard:** Integrated AI Assistant, conversation history, authorized Resources/Academics/Placements browser, Faculty document upload, and Admin user management.

## Architecture

```mermaid
flowchart LR
    UI["React + TypeScript + Vite Frontend"] -->|JWT Bearer| API["FastAPI Backend"]
    API --> AUTH["Auth & RBAC Middleware (JWT + Role + Dept)"]
    AUTH --> ADMIN["Admin Router (/api/admin/*)"]
    AUTH --> DOCS["Documents Router (/api/documents/*)"]
    AUTH --> CHAT["RAG Chat Router (/api/chat/*)"]
    DOCS --> EXTRACT["Text Extractor & Chunker"]
    EXTRACT --> VEC["Embeddings & Vector Store (SQLite)"]
    CHAT --> VEC
    CHAT --> LLM["Gemini API (Optional) / Grounded Synthesis"]
    ADMIN --> DB[("SQLite (campusai.db)")]
    DOCS --> DB
    CHAT --> DB
```

## Tech Stack

- **Backend:** Python 3.14, FastAPI, SQLAlchemy, SQLite, PyJWT, pwdlib (Argon2), Uvicorn
- **RAG & Document Processing:** Custom PDF/TXT text extraction, overlapping chunking, vector embeddings & cosine similarity (supports optional `GEMINI_API_KEY` for `text-embedding-004` + `gemini-2.5-flash`, with built-in offline local vectorization & grounded extractive synthesis)
- **Frontend:** React 19, TypeScript, Vite, Lucide Icons

## Setup & Installation

### 1. Backend Setup

```powershell
cd CampusAI
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

Copy `.env.example` to `.env` and set a strong `JWT_SECRET_KEY` (and optionally `GEMINI_API_KEY`).

Create the first Admin account (one-time CLI setup):

```powershell
.\.venv\Scripts\python.exe -m backend.admin
```

Start the FastAPI backend:

```powershell
.\.venv\Scripts\python.exe -m uvicorn backend.main:app --reload
```

Swagger API documentation will be available at `http://127.0.0.1:8000/docs`.

### 2. Frontend Setup

```powershell
cd CampusAI\frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

## Production Deployment Notes

- Set `JWT_SECRET_KEY` to a cryptographically strong random string and configure `FRONTEND_ORIGIN` in `.env` to your deployed frontend URL.
- Build the frontend for production with `npm run build` (outputs to `frontend/dist/`).
- Run FastAPI in production without `--reload` (e.g., `uvicorn backend.main:app --host 0.0.0.0 --port 8000`).
