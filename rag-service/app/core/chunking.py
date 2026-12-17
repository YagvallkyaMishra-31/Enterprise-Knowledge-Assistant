from langchain_text_splitters import RecursiveCharacterTextSplitter


def chunk_pages(pages: list[str], is_pdf: bool):
    """Yield document-wide chunk indices and one-based PDF page numbers."""
    splitter = RecursiveCharacterTextSplitter(chunk_size=800, chunk_overlap=100)
    index = 0
    for number, page in enumerate(pages, 1):
        for text in splitter.split_text(page.replace("\x00", "")):
            if text.strip():
                yield index, text, number if is_pdf else None
                index += 1
