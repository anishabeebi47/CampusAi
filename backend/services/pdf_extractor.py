import io
import re
import zlib


def _unescape_pdf_string(raw: str) -> str:
    """Decode basic PDF literal string escape sequences."""
    replacements = {
        r"\n": "\n",
        r"\r": "\r",
        r"\t": "\t",
        r"\(": "(",
        r"\)": ")",
        r"\\": "\\",
    }
    for escaped, actual in replacements.items():
        raw = raw.replace(escaped, actual)
    return raw


def _extract_pdf_text_operators(stream_text: str) -> list[str]:
    """Extract text from PDF BT...ET blocks (Tj and TJ operators)."""
    chunks: list[str] = []
    # Match literal strings inside parentheses in text objects
    for tj_array in re.findall(r"\[(.*?)\]\s*TJ", stream_text, flags=re.DOTALL):
        parts = re.findall(r"\((?:\\.|[^\\)])*\)", tj_array)
        if parts:
            line = "".join(_unescape_pdf_string(p[1:-1]) for p in parts)
            if line.strip():
                chunks.append(line.strip())

    for single in re.findall(r"\(((?:\\.|[^\\)])*)\)\s*Tj", stream_text):
        cleaned = _unescape_pdf_string(single).strip()
        if cleaned:
            chunks.append(cleaned)

    return chunks


def _extract_pdf_pure_python(file_bytes: bytes) -> str:
    """Fallback pure-Python PDF text extractor supporting uncompressed & FlateDecode streams."""
    extracted: list[str] = []

    for match in re.finditer(rb"stream\r?\n(.*?)\r?\nendstream", file_bytes, flags=re.DOTALL):
        raw_stream = match.group(1)
        decoded_bytes = raw_stream
        try:
            decoded_bytes = zlib.decompress(raw_stream)
        except zlib.error:
            pass

        stream_text = decoded_bytes.decode("latin-1", errors="ignore")
        if "BT" in stream_text and ("Tj" in stream_text or "TJ" in stream_text):
            extracted.extend(_extract_pdf_text_operators(stream_text))

    # Fallback: check entire file if streams were not matched cleanly
    if not extracted:
        full_text = file_bytes.decode("latin-1", errors="ignore")
        extracted.extend(_extract_pdf_text_operators(full_text))

    return "\n".join(extracted)


def extract_text_from_file(file_bytes: bytes, filename: str) -> str:
    """Extract normalized text from PDF or plain-text campus documents."""
    lower_name = (filename or "").lower()

    if lower_name.endswith((".txt", ".md", ".csv")):
        text = file_bytes.decode("utf-8", errors="ignore")
        return re.sub(r"\n{3,}", "\n\n", text).strip()

    if lower_name.endswith(".pdf"):
        # Prefer pypdf if installed in the environment
        try:
            from pypdf import PdfReader  # type: ignore

            reader = PdfReader(io.BytesIO(file_bytes))
            pages = [page.extract_text() or "" for page in reader.pages]
            text = "\n\n".join(p.strip() for p in pages if p.strip())
            if text.strip():
                return re.sub(r"\n{3,}", "\n\n", text).strip()
        except ImportError:
            pass

        text = _extract_pdf_pure_python(file_bytes)
        return re.sub(r"\n{3,}", "\n\n", text).strip()

    raise ValueError("Unsupported file format. Please upload a PDF or TXT document.")
