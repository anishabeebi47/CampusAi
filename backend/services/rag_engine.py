import hashlib
import json
import math
import os
import re
import urllib.error
import urllib.request
from typing import Any


EMBEDDING_DIM = 256
SIMILARITY_THRESHOLD = 0.12


def chunk_text(text: str, chunk_size: int = 600, overlap: int = 100) -> list[str]:
    """Split extracted document text into overlapping semantic chunks."""
    cleaned = re.sub(r"\s+", " ", (text or "")).strip()
    if not cleaned:
        return []

    if len(cleaned) <= chunk_size:
        return [cleaned]

    chunks: list[str] = []
    start = 0
    text_len = len(cleaned)

    while start < text_len:
        end = min(start + chunk_size, text_len)
        if end < text_len:
            # Prefer breaking on sentence or word boundary
            sentence_break = cleaned.rfind(". ", start + chunk_size // 2, end)
            space_break = cleaned.rfind(" ", start + chunk_size // 2, end)
            if sentence_break != -1:
                end = sentence_break + 1
            elif space_break != -1:
                end = space_break

        piece = cleaned[start:end].strip()
        if piece:
            chunks.append(piece)

        if end >= text_len:
            break
        start = max(end - overlap, start + 1)

    return chunks


def _local_embedding(text: str, dim: int = EMBEDDING_DIM) -> list[float]:
    """Deterministic local dense vector using word + character trigram hashing."""
    vec = [0.0] * dim
    normalized = (text or "").lower()
    words = re.findall(r"[a-z0-9]+", normalized)

    for word in words:
        h = int(hashlib.blake2b(word.encode("utf-8"), digest_size=8).hexdigest(), 16)
        vec[h % dim] += 2.0
        if len(word) >= 4:
            for i in range(len(word) - 2):
                tri = word[i : i + 3]
                th = int(hashlib.blake2b(tri.encode("utf-8"), digest_size=8).hexdigest(), 16)
                vec[th % dim] += 0.5

    norm = math.sqrt(sum(v * v for v in vec))
    if norm > 0:
        vec = [round(v / norm, 6) for v in vec]
    return vec


def _gemini_embedding(text: str, api_key: str) -> list[float] | None:
    """Call Gemini embedding API if GEMINI_API_KEY is configured."""
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"text-embedding-004:embedContent?key={api_key}"
    )
    payload = json.dumps({
        "model": "models/text-embedding-004",
        "content": {"parts": [{"text": text[:8000]}]},
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=10) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            values = data.get("embedding", {}).get("values")
            if isinstance(values, list) and values:
                return [float(x) for x in values]
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
        return None
    return None


def generate_embedding(text: str) -> tuple[list[float], str]:
    """Generate an embedding vector using Gemini if configured, else local vectorization."""
    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        remote = _gemini_embedding(text, api_key)
        if remote:
            return remote, "gemini"
    return _local_embedding(text), "local"


def cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    """Compute cosine similarity between two equal-length vectors."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def _gemini_generate(query: str, context_blocks: list[str], api_key: str) -> str | None:
    """Generate a grounded RAG answer using Gemini if GEMINI_API_KEY is configured."""
    model = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
    url = (
        "https://generativelanguage.googleapis.com/v1beta/models/"
        f"{model}:generateContent?key={api_key}"
    )
    prompt = (
        "You are CampusAI, a helpful Smart Campus Assistant. "
        "Answer the user's question ONLY using the authorized campus document excerpts below. "
        "Cite sources by their [Source N] tag. "
        "If the excerpts do not contain enough information, clearly state that the information "
        "is not available in the authorized campus documents.\n\n"
        f"Authorized Campus Excerpts:\n" + "\n\n".join(context_blocks) + "\n\n"
        f"Question: {query}\nAnswer:"
    )
    payload = json.dumps({
        "contents": [{"parts": [{"text": prompt}]}],
        "generationConfig": {"temperature": 0.2},
    }).encode("utf-8")

    req = urllib.request.Request(
        url,
        data=payload,
        headers={"Content-Type": "application/json"},
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            candidates = data.get("candidates", [])
            if candidates:
                parts = candidates[0].get("content", {}).get("parts", [])
                text = "".join(p.get("text", "") for p in parts).strip()
                if text:
                    return text
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
        return None
    return None


def generate_rag_answer(query: str, retrieved: list[dict[str, Any]]) -> tuple[str, str]:
    """Generate an answer from retrieved authorized chunks using Gemini or grounded extraction."""
    if not retrieved:
        return (
            "I could not find relevant information in the campus documents you are authorized to access. "
            "Please try rephrasing your question or contact your department faculty/administrator.",
            "unavailable",
        )

    context_blocks = [
        f"[Source {idx}] {item['title']} ({item['department']} · {item['category']}):\n{item['content']}"
        for idx, item in enumerate(retrieved, start=1)
    ]

    api_key = os.getenv("GEMINI_API_KEY", "").strip()
    if api_key:
        llm_answer = _gemini_generate(query, context_blocks, api_key)
        if llm_answer:
            return llm_answer, "gemini"

    # Grounded extractive synthesis fallback (works 100% offline)
    query_terms = set(re.findall(r"[a-z0-9]+", query.lower()))
    bullets: list[str] = []
    for idx, item in enumerate(retrieved[:3], start=1):
        sentences = re.split(r"(?<=[.!?])\s+", item["content"].strip())
        scored_sentences = sorted(
            sentences,
            key=lambda s: len(query_terms & set(re.findall(r"[a-z0-9]+", s.lower()))),
            reverse=True,
        )
        best = " ".join(scored_sentences[:2]).strip() or item["content"][:280].strip()
        bullets.append(f"- {best} [Source {idx}: {item['title']}]")

    answer = "Based on your authorized campus documents:\n\n" + "\n".join(bullets)
    return answer, "extractive"
