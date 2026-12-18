"""Keep physical PDF page boundaries, including blank pages."""
from pathlib import Path
from io import BytesIO

import pypdf
from app.core.office import office_pages


class ExtractionError(Exception):
    """A safe, user-facing extraction failure."""


def extract_pages(path: Path, original: bytes | None = None) -> list[str]:
    try:
        if path.suffix.lower() in (".txt", ".md"):
            data = path.read_bytes() if original is None else original
            if b"\x00" in data or data.startswith(b"%PDF-"):
                raise ExtractionError("Choose a plain UTF-8 text file.")
            return [data.decode("utf-8-sig")]
        if path.suffix.lower() in (".docx", ".pptx", ".xlsx"):
            try:
                return office_pages(path.read_bytes() if original is None else original, path.suffix.lower())
            except Exception as exc:
                raise ExtractionError("Use a smaller, unlocked Office file with up to 20 sheets or slides.") from exc
        if path.suffix.lower() != ".pdf":
            raise ExtractionError("Upload a PDF, TXT or Markdown file.")
        with (path.open("rb") if original is None else BytesIO(original)) as source:
            if b"%PDF-" not in source.read(1024):
                raise ExtractionError("Cannot read the PDF. Check the file and upload it again.")
            source.seek(0)
            reader = pypdf.PdfReader(source)
            if reader.is_encrypted:
                raise ExtractionError("Upload an unlocked copy of this PDF.")
            if original is not None and len(reader.pages) > 20:
                raise ExtractionError("Use a PDF with at most 20 pages.")
            return [page.extract_text() or "" for page in reader.pages]
    except ExtractionError:
        raise
    except UnicodeDecodeError as exc:
        raise ExtractionError("Save the document as UTF-8 and upload it again.") from exc
    except OSError as exc:
        raise ExtractionError("Cannot read the stored file. Upload it again.") from exc
    except Exception as exc:
        raise ExtractionError("Cannot read the PDF. Check the file and upload it again.") from exc
