"""Keep physical PDF page boundaries, including blank pages."""
from pathlib import Path

import pypdf


class ExtractionError(Exception):
    """A safe, user-facing extraction failure."""


def extract_pages(path: Path) -> list[str]:
    try:
        if path.suffix.lower() in (".txt", ".md"):
            return [path.read_text(encoding="utf-8-sig")]
        if path.suffix.lower() != ".pdf":
            raise ExtractionError("Upload a PDF, TXT or Markdown file.")
        with path.open("rb") as source:
            reader = pypdf.PdfReader(source)
            if reader.is_encrypted:
                raise ExtractionError("Upload an unlocked copy of this PDF.")
            return [page.extract_text() or "" for page in reader.pages]
    except ExtractionError:
        raise
    except UnicodeDecodeError as exc:
        raise ExtractionError("Save the document as UTF-8 and upload it again.") from exc
    except OSError as exc:
        raise ExtractionError("Cannot read the stored file. Upload it again.") from exc
    except Exception as exc:
        raise ExtractionError("Cannot read the PDF. Check the file and upload it again.") from exc
