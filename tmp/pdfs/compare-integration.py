from pathlib import Path

import pymupdf

reference_dir = Path("output/pdf")
current_dir = Path("tmp/pdfs/integration-current")
count = 0
for language in ("en", "id"):
    filename = f"aidss-analysis-visual-synthetic-{language}.pdf"
    with pymupdf.open(reference_dir / filename) as reference:
        with pymupdf.open(current_dir / filename) as current:
            assert len(reference) == len(current), filename
            for original, actual in zip(reference, current, strict=True):
                a = original.get_pixmap()
                b = actual.get_pixmap()
                assert (a.width, a.height, a.samples) == (b.width, b.height, b.samples), filename
                count += 1
print(f"Pixel-identical reference pages: {count}")
