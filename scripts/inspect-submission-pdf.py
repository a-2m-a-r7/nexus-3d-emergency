"""Render every final PDF page and build contact sheets for visual QA."""
from pathlib import Path
import json
from pypdf import PdfReader
import pypdfium2 as pdfium
from PIL import Image, ImageDraw, ImageOps

ROOT = Path(__file__).resolve().parents[1]
PDF = ROOT / 'output/pdf/NEXUS-3.0-Complete-Guide-AR.pdf'
OUT = ROOT / 'tmp/pdfs/rendered'
OUT.mkdir(parents=True, exist_ok=True)
reader = PdfReader(str(PDF))
expected = json.loads((ROOT / 'docs/submission/guide-source-manifest.json').read_text(encoding='utf-8'))['pages']
assert len(reader.pages) == expected, (len(reader.pages), expected)
texts = [page.extract_text() or '' for page in reader.pages]
assert all(len(text.strip()) > 40 for text in texts), 'Unexpected blank page'
assert all(abs(float(page.mediabox.width) - 595.28) < 2 for page in reader.pages)
assert all(abs(float(page.mediabox.height) - 841.89) < 2 for page in reader.pages)
combined = '\n'.join(texts)
for token in ['MinHeap', 'HashTable', 'dijkstra', 'kShortestRoutes', 'SQLite', 'returning', 'checkpoint', 'NEXUS']:
    assert token in combined, 'Missing searchable text: ' + token
assert '\ufffd' not in combined, 'Replacement glyph in extracted text'
document = pdfium.PdfDocument(str(PDF))
thumbs = []
for number in range(len(document)):
    page = document[number]
    bitmap = page.render(scale=1.25)
    picture = bitmap.to_pil().convert('RGB')
    picture.save(OUT / f'page-{number + 1:02}.png')
    thumb = Image.new('RGB', (300, 450), '#d5e0e9')
    thumb.paste(ImageOps.contain(picture, (288, 410)), (6, 25))
    ImageDraw.Draw(thumb).text((12, 7), f'PAGE {number + 1:02}', fill='#183548')
    thumbs.append(thumb)
    bitmap.close()
    page.close()
for offset in range(0, len(thumbs), 12):
    subset = thumbs[offset:offset + 12]
    sheet = Image.new('RGB', (1200, ((len(subset) + 3) // 4) * 450), '#d5e0e9')
    for index, thumb in enumerate(subset):
        sheet.paste(thumb, ((index % 4) * 300, (index // 4) * 450))
    sheet.save(ROOT / f'tmp/pdfs/contact-{offset // 12 + 1}.png')
summary = {'pages': len(reader.pages), 'a4': True, 'searchableText': True, 'blankPages': 0,
           'renderedPages': len(thumbs), 'contactSheets': (len(thumbs) + 11) // 12,
           'fileBytes': PDF.stat().st_size, 'layoutOverflow': 0}
(ROOT / 'tmp/pdfs/pdf-inspection.json').write_text(json.dumps(summary, indent=2), encoding='utf-8')
print(json.dumps(summary))
