"""Bounded text extraction from OOXML. Never open external relationships."""
import re
from io import BytesIO
from zipfile import ZipFile
from xml.etree import ElementTree as XML


def office_pages(data, suffix):
    with ZipFile(BytesIO(data)) as archive:
        entries = archive.infolist()
        if len(entries) > 512 or sum(x.file_size for x in entries) > 12 * 1024**2:
            raise ValueError("Archive too large")

        def read(name):
            content = archive.read(name)
            if len(content) > 3 * 1024**2 or b'<!' in content or b'\0' in content:
                raise ValueError("Unsupported XML")
            tree = XML.fromstring(content.decode('utf-8-sig'))
            for element in tree.iter():
                element.tag = element.tag.split('}')[-1]
            return tree

        def text(node):
            return ''.join(t.text or '' for t in node.iter('t'))

        names = archive.namelist()
        if len(set(names)) != len(names) or any(entry.flag_bits & 1 for entry in entries):
            raise ValueError("Ambiguous or encrypted package")
        if any(name.lower().endswith('vbaproject.bin') for name in names):
            raise ValueError("Macro-enabled packages are not supported")
        if '[Content_Types].xml' not in names:
            raise ValueError("Missing package metadata")
        if suffix == '.docx':
            return ['\n'.join(text(p) for p in read('word/document.xml').iter('p'))]
        slides = suffix == '.pptx'
        pattern = r'ppt/slides/slide(\d+)\.xml' if slides else r'xl/worksheets/sheet(\d+)\.xml'
        parts = sorted((int(m[1]), name) for name in names if (m := re.fullmatch(pattern, name)))
        if not 1 <= len(parts) <= 20:
            raise ValueError("Invalid part count")
        strings = []
        if not slides and 'xl/sharedStrings.xml' in names:
            strings = [text(item) for item in read('xl/sharedStrings.xml').iter('si')]
        pages = []
        budget = 200000
        for number, name in parts:
            tree = read(name)
            if slides:
                pages.append(f"Slide {number}\n" + '\n'.join(text(p) for p in tree.iter('p')))
                continue
            lines = []
            for row in tree.iter('row'):
                values = []
                for cell in row.findall('c'):
                    value = cell.findtext('v') or text(cell)
                    if cell.get('t') == 's':
                        if not value.isdecimal():
                            raise ValueError("Invalid string index")
                        value = strings[int(value)]
                    budget -= len(value) + 1
                    if budget < 0:
                        raise ValueError("Too many cells")
                    if value:
                        values.append(f"{cell.get('r', '')} {value}")
                if values:
                    lines.append(' | '.join(values))
            if lines:
                pages.append(f"Sheet {number}\n" + '\n'.join(lines))
        return pages
