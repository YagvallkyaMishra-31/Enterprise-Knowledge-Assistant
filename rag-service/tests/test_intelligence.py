from io import BytesIO
from pathlib import Path
from unittest import TestCase
from unittest.mock import patch
from zipfile import ZipFile

from app.core.extraction import extract_pages, ExtractionError
from app.core.summary import highlights, summarize, task_for, wants_summary
from app.core.providers import GenerationError


def package(files):
    data = BytesIO()
    with ZipFile(data, 'w') as archive:
        archive.writestr('[Content_Types].xml', '<Types/>')
        for name, content in files.items():
            archive.writestr(name, content)
    return data.getvalue()


class IntelligenceTests(TestCase):
    def test_docx(self):
        data = package({'word/document.xml': '<w:p xmlns:w="urn:w"><w:t>Alpha</w:t></w:p>'})
        self.assertEqual(extract_pages(Path('test.docx'), data), ['Alpha'])

    def test_pptx(self):
        data = package({'ppt/slides/slide10.xml': '<p><t>End</t></p>',
                        'ppt/slides/slide2.xml': '<p><t>Start</t></p>'})
        self.assertEqual(extract_pages(Path('test.pptx'), data), ['Slide 2\nStart', 'Slide 10\nEnd'])

    def test_sheet(self):
        data = package({'xl/sharedStrings.xml': '<si><t>Cost</t></si>',
                        'xl/worksheets/sheet1.xml': '<row><c r="A1" t="s"><v>0</v></c><c r="B1"><v>99</v></c></row>'})
        self.assertEqual(extract_pages(Path('test.xlsx'), data), ['Sheet 1\nA1 Cost | B1 99'])

    def test_reject_invalid_office(self):
        for data in (b'zip', package({'word/document.xml': '<p/>', 'word/vbaProject.bin': 'test'}), package({'word/document.xml': '<!DOCTYPE test><test/>'}),
                     package({'word/document.xml': 'x'*3200000})):
            with self.assertRaises(ExtractionError):
                extract_pages(Path('test.docx'), data)

    def test_actions(self):
        self.assertTrue(wants_summary('कार्य सूची'))
        mode = task_for('Action items')
        self.assertEqual(mode, 'actions')
        result = highlights([('1', 'a', 1, 1, 'Forecast for Friday. Submit by Friday.')], mode)
        self.assertEqual([i['chunkText'] for i in result], ['Submit by Friday.'])

    @patch('app.core.summary.get_db_connection')
    @patch('app.core.summary.generate_answer', side_effect=GenerationError())
    def test_brief_outage(self, _, db):
        cur = db.return_value.cursor.return_value.__enter__.return_value
        cur.fetchall.side_effect = [[('a',)], [('a', 'study.pdf', 0, 1, 'Study by Friday.')]]
        answer, refs = summarize('owner', ['a'], 'brief')
        self.assertIn('Study by Friday.', answer)
        self.assertEqual(refs[0]['pageNumber'], 1)

    def test_late_answer_is_visible_in_verbatim_excerpt(self):
        from app.services.rag_query_service import evidence_window
        text = "General background. " * 23 + "Payroll closes on January 27."
        excerpt = evidence_window(text, "When does payroll close?", "January 27.")
        self.assertIn("January 27", excerpt)
        self.assertIn(excerpt.strip("…"), text)
        self.assertLessEqual(len(excerpt.strip("…")), 150)
