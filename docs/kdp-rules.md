# KDP rules

Source: product plan section 4. Re-verify every value against the KDP help pages
before launch. In code, these rules live in ONE module, `src/lib/kdp`, with tests (T7).

| Rule | Value |
|---|---|
| Trim sizes (MVP) | 8.5×11", 8×10", 6×9", 5×8" |
| Page size | Exactly the trim size (no bleed). Bleed adds 0.125" to width, 0.25" to height |
| File | One page per PDF page, not spreads |
| Minimum page count | 24 (paperback) |
| Page count | Even; pad with a blank page (KDP rounds up) |
| Gutter (inside) by page count | 24–150: 0.375"; 151–300: 0.5"; 301–500: 0.625"; 501–700: 0.75"; 701–828: 0.875" |
| Outside margins | ≥ 0.25" without bleed, ≥ 0.375" with bleed |
| Spine width | White: pages × 0.002252"; cream: pages × 0.0025" |
| Spine text | Only on books over ~79 pages; calculator must warn otherwise |
| Cover (full wrap) width | bleed + back + spine + front + bleed, bleed = 0.125" |
| Fonts | Must be embedded in the PDF |

Puzzle interiors use no bleed; keep all content inside margins.

Units: inches in the KDP module; convert to PDF points (×72) only in `src/lib/pdf`.
