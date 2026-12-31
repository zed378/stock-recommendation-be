"""Render offline PDF fixtures and check printable bounds and text overlaps."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

import pymupdf

parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument(
    "--output", type=Path, default=Path(__file__).resolve().parents[2] / "output" / "pdf"
)
parser.add_argument("--pattern", default="aidss-analysis-visual-synthetic-*.pdf")
parser.add_argument("--prefix", default="aidss-analysis-visual")
args = parser.parse_args()
output = args.output.resolve()
results = []
documents = [
    (filename, pymupdf.open(filename))
    for filename in sorted(output.glob(args.pattern))
]
if not documents:
    raise SystemExit("Generate the matching PDF reports before running this review.")
total = sum(len(doc) for _, doc in documents)
contact = pymupdf.open()
sheet = contact.new_page(width=800, height=285 * ((total + 3) // 4))
tile_index = 0
for filename, doc in documents:
    record = {
        "file": filename.name, "pages": len(doc), "bytes": filename.stat().st_size,
        "issues": [], "vector_paths": 0,
    }
    for number, page in enumerate(doc, 1):
        spans = [
            span for block in page.get_text("dict")["blocks"] if block["type"] == 0
            for line in block["lines"] for span in line["spans"] if span["text"].strip()
        ]
        for span in spans:
            x0, y0, x1, y1 = span["bbox"]
            if x0 < 47 or x1 > page.rect.width - 47 or y0 < 15 or y1 > page.rect.height - 12:
                record["issues"].append({
                    "page": number, "kind": "bounds", "text": span["text"],
                    "bbox": list(span["bbox"]),
                })
            if span["size"] >= 9.4 and y0 > 90 and y1 < 777 and (y0 < 106 or y1 > 760):
                record["issues"].append({
                    "page": number, "kind": "body-band", "text": span["text"],
                    "bbox": list(span["bbox"]),
                })
        for index, span in enumerate(spans):
            rect = pymupdf.Rect(span["bbox"])
            for other in spans[index + 1:]:
                overlap = rect & pymupdf.Rect(other["bbox"])
                if overlap.width > 2 and overlap.height > 3:
                    record["issues"].append({
                        "page": number, "kind": "text-overlap",
                        "text": [span["text"], other["text"]],
                    })
        paths = page.get_drawings()
        record["vector_paths"] += len(paths)
        pix = page.get_pixmap(matrix=pymupdf.Matrix(1.5, 1.5), alpha=False)
        if number <= 3 and filename.stem.endswith(("-en", "-id")):
            pix.save(output / f"{filename.stem}-page-{number}.png")
        x = (tile_index % 4) * 200
        y = (tile_index // 4) * 285
        sheet.show_pdf_page(pymupdf.Rect(x + 8, y + 5, x + 192, y + 266), doc, number - 1)
        label = filename.stem.removeprefix("aidss-analysis-visual-synthetic-")
        sheet.insert_text((x + 8, y + 278), f"{label} / {number}", fontsize=8)
        tile_index += 1
    results.append(record)
sheet.get_pixmap(matrix=pymupdf.Matrix(1.3, 1.3), alpha=False).save(
    output / f"{args.prefix}-contact-sheet.png"
)
(output / f"{args.prefix}-review.json").write_text(
    json.dumps(results, indent=2), encoding="utf8"
)
print(json.dumps(results, indent=2))
if any(result["issues"] for result in results):
    raise SystemExit(1)
