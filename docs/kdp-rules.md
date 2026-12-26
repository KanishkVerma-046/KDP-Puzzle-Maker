# KDP rules

Verified on 2026-10-26 against the KDP help pages linked under each table; the cover
rules (spine factors, the cover table, the barcode box: `COVER_VERIFIED_ON`) again on
2026-11-10 for the cover template (T23), with no changes. In code, these
rules live in ONE module, `src/lib/kdp` (data in `data.ts`, each table with its
`sourceUrl` and `verifiedOn`). Nothing else may hard-code a KDP number.

Sources:

- [M] Set trim size, bleed and margins: https://kdp.amazon.com/en_US/help/topic/GVBQ3CMEQW3W2VL6
- [T] Print options (trim sizes): https://kdp.amazon.com/en_US/help/topic/G201834180
- [C] Create a paperback cover: https://kdp.amazon.com/help/topic/G201953020
- [S] Paperback submission guidelines: https://kdp.amazon.com/help/topic/G201857950
- [B] Barcodes: https://kdp.amazon.com/en_US/help/topic/G5HDYGP4BXLX4RUW
- [L] Low-content books: https://kdp.amazon.com/en_US/help/topic/GGE5T76TWKA85DJM
- [P] Printing cost: https://kdp.amazon.com/en_US/help/topic/G201834340
- [R] Paperback royalty: https://kdp.amazon.com/en_US/help/topic/G201834330
- [E] Expanded Distribution: https://kdp.amazon.com/en_US/help/topic/GQTT4W3T5AYK7L45

If a value can't be re-verified, keep it, set `verified: false` on its table in
`data.ts` and mark it "unverified" here. All values below were verified.

## Interior: file and page

| Rule | Value | Source |
|---|---|---|
| File | Single pages, not spreads; all fonts embedded | [S] |
| Page size, no bleed | Exactly the trim size | [M] |
| Page size, bleed | Trim + 0.125" width, + 0.25" height (0.125" on top, bottom and outside edge) | [M] [S] |
| Bleed scope | If one page bleeds, the whole file is set up with bleed; bleed needs a PDF | [M] |
| Page count | Minimum 24 (72 for standard colour); maximum per trim and ink/paper (table below) | [S] [M] |
| Even page count | KDP rounds the page count up to an even number; we pad with blank pages | [S] |
| Page sides | Odd page numbers on right-hand pages, even on left (left-to-right books) | [S] |
| Minimum font size | 7 pt | [S] |
| Minimum line weight | 0.75 pt (0.01", 0.3 mm) | [S] |
| Minimum grayscale fill | 10% | [S] |
| Image resolution | Minimum 300 DPI (600 recommended maximum) | [S] |
| Blank pages | At most 4 in a row at the start or in the middle, 10 at the end (help topic G201834260, checked 2026-12-23) | [S] |

Puzzle interiors use no bleed; keep all content inside margins.

## Interior: margins [M] [S]

Margins are measured from the edge of the PDF page (so with bleed the page and its
margins both include the 0.125" bleed). Inside margin and gutter must be the same value.

| Page count | Inside (gutter) | Outside, top, bottom: no bleed | With bleed |
|---|---|---|---|
| 24–150 | 0.375" | ≥ 0.25" | ≥ 0.375" |
| 151–300 | 0.5" | ≥ 0.25" | ≥ 0.375" |
| 301–500 | 0.625" | ≥ 0.25" | ≥ 0.375" |
| 501–700 | 0.75" | ≥ 0.25" | ≥ 0.375" |
| 701–828 | 0.875" | ≥ 0.25" | ≥ 0.375" |

Top, bottom and outside margins don't have to match each other.

### Margin profiles (ours)

| Profile | Inside | Outside, top, bottom |
|---|---|---|
| `minimum` | KDP gutter | KDP minimum (0.25" / 0.375" with bleed) |
| `recommended` (default) | KDP gutter + 0.125" | KDP minimum + 0.25" (0.5" / 0.625" with bleed) |

The allowances live in `MARGIN_ALLOWANCES` in `src/lib/kdp/margins.ts`. They absorb the
0.125" trim variance KDP mentions for covers and keep puzzles off the fold.

## Paperback trim sizes and page limits (kdp.amazon.com) [M] [S]

Large trim: wider than 6.12" or taller than 9" (different print cost [M]; the printing cost
tables price large trims higher, for black ink both below and above 110 pages [P]; prices
themselves are not stored). Custom paperback
trims are allowed (width 4–8.5", height 6–11.69") but not supported by this app yet [T].

| Trim (w × h) | Large | Black, white | Black, cream | Black, groundwood | Standard colour | Premium colour |
|---|---|---|---|---|---|---|
| 5 × 8 | no | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 5.06 × 7.81 | no | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 5.25 × 8 | no | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 5.5 × 8.5 | no | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 6 × 9 | no | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 6.14 × 9.21 | yes | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 6.69 × 9.61 | yes | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 7 × 10 | yes | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 7.44 × 9.69 | yes | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 7.5 × 9.25 | yes | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 8 × 10 | yes | 24–828 | 24–776 | 24–812 | 72–600 | 24–828 |
| 8.25 × 6 | yes | 24–800 | 24–750 | 24–784 | 72–600 | 24–800 |
| 8.25 × 8.25 | yes | 24–800 | 24–750 | 24–784 | 72–600 | 24–800 |
| 8.5 × 8.5 | yes | 24–590 | 24–550 | 24–578 | 72–600 | 24–590 |
| 8.5 × 11 | yes | 24–590 | 24–550 | 24–578 | 72–600 | 24–590 |
| 8.27 × 11.69 | yes | 24–780 | 24–730 | 24–764 | not available | 24–590 |

- No trim excludes cream paper. Only 8.27 × 11.69 (A4) excludes a paper/ink: standard colour.
- Cream and groundwood are black ink only; colour is printed on white paper.
- Groundwood is a current option ("now available for paperback books with black and white
  interiors", about 5% cheaper per page) [T].
- Hardcover (Phase 2, not implemented): 75–550 pages, trims 5.5×8.5, 6×9, 6.14×9.21, 7×10,
  8.25×11; no groundwood or standard colour [M].

## Spine width [C] [S]

| Ink and paper | Inches per page |
|---|---|
| Black, white | 0.002252 |
| Black, cream | 0.0025 |
| Black, groundwood | 0.00235 [S] |
| Standard colour (white) | 0.002252 [C] |
| Premium colour (white) | 0.002347 |

[S] lists one "colour paper" factor (0.002347); [C] splits premium (0.002347) and standard
(0.002252). We use [C].

## Cover [C] [S] [L]

| Rule | Value |
|---|---|
| Format | One PDF: back cover, spine, front cover as one image |
| Width | bleed + back (trim width) + spine + front (trim width) + bleed |
| Height | bleed + trim height + bleed |
| Bleed | 0.125" on all outside edges |
| Front/back text safe zone | ≥ 0.125" inside the trim lines; no front/back text in the spine |
| Spine text | Allowed from 79 pages ([C]: "at least 79"; [S]: "more than 79"); Cover Creator needs 80 |
| Spine text clearance | ≥ 0.0625" between text and each spine edge |
| Fold variance | 0.0625" either side of each fold line |
| Borders | Not recommended; if used, ≥ 0.25" inside the trim line |
| Spine shift | "up to 0.0125" (3.2 mm)" is acceptable: the inch and mm values disagree (3.2 mm = 0.125"); not used in calculations |
| Minimum font size | 7 pt |
| Images | ≥ 300 DPI; file < 650 MB (40 MB recommended) |
| Barcode | [L]: KDP places it "in a 2" (50.8 mm) by 1.2" (30.5 mm) white box in the lower right-hand corner of your book's back cover" when you don't supply one. [C] and [S] give no size. No paperback page gives its offset from the trim or spine (the hardcover page's 0.76" from the bottom and 0.25" from the hinge are hardcover rules), so `coverSize()` stores the size and corner only. A barcode you supply must be at least 0.25" (6.3 mm) from the spine and trim ([B], checked 2026-12-25: `OWN_BARCODE`) |
| Colour | [C]: images in CMYK; spot colours converted to CMYK; colour profiles are removed; avoid mixing colour spaces |
| File | [C]: flatten transparencies, embed fonts, no locked or encrypted files |

Re-check 2026-11-10 (T23): [C], [S] and [L] still give every value above. Noted, no change:
[S] adds "Any content you don't intend to be trimmed off should be a minimum of 0.25" (6.4 mm)
from the outside cover edge", which is the file's edge, so 0.125" of bleed plus our 0.125"
safe inset; [C] still has the "0.0125" (3.2mm)" spine shift typo; [C] still gives no
groundwood spine factor (we keep [S]'s 0.00235"). KDP's cover calculator page now validates
page counts "between 24 - 830" and "76 - 550" without saying which binding each is for; the
help pages' 828 maximum stays our rule.

Our cover template (`coverTemplate()`, `src/lib/cover`) draws these values and nothing
else: bleed, trim and fold lines, the safe zones, the spine text area from 79 pages, and the
barcode box 0.25" from the spine and bottom trim (`barcodeBox()`; approximate for KDP's own box, as
above), the same place as the calculator's diagram. Paperback only.

Our cover safe zones (`coverSize()`): front and back panels inset 0.125" on every side
(covers the trim lines and the fold variance); spine safe zone inset 0.0625" left and
right and 0.125" top and bottom. With an even page count, the 79-page rule means 80 in
practice.

Units: inches in the KDP module. `contentBox()` also returns points (72/in) for the PDF
writer; other conversions to points happen only in `src/lib/pdf`.

## Paperback royalty and printing cost [R] [P] [E]

Read 2026-12-26 and checked against KDP's royalty calculator (signed out) the same day.
Data: `src/lib/kdp/royalty-data.ts`; arithmetic: `royalty.ts`; the calculator's answers for
45 books on every marketplace: `__fixtures__/kdp-royalty-calculator.json`. Amounts per
marketplace live in the data module, not here.

| Rule | Value | Source |
|---|---|---|
| Royalty | list price × rate − printing cost | [R] |
| Rates | 60% from a threshold per marketplace (9.99 USD/EUR, 7.99 GBP, 13.99 CAD/AUD, 1000 JPY, 40 PLN, 110 SEK), 50% below; Expanded Distribution 40% | [R] |
| Printing cost | fixed for short books, else fixed + pages × per page; large trims (wider than 6.12" or taller than 9") cost more | [P] |
| Per page from | black 110 (Amazon.com.au 108), groundwood the same, premium colour 42, standard colour 72 (no short band) | [P], calculator |
| Standard colour | not printed on Amazon.com.au | [P], calculator |
| Minimum list price | cost ÷ 50% if that is below the threshold, else max(threshold, cost ÷ 60%); to the nearest currency unit | [P], calculator |
| Maximum list price | 250 USD/EUR/GBP, 350 CAD/AUD, 30,000 JPY, 1,200 PLN, 2,500 SEK | [P] |
| Expanded Distribution | US and UK list prices only; a trim table per ink and paper | [E] |

Where the sources disagree (re-check these):

- [P] lists black-ink books of 110 pages in both bands, and keeps 108 on .com.au in the
  fixed band; the calculator charges both per page.
- [P] puts groundwood's fixed cost at 24–112 pages on every marketplace; the calculator
  charges per page at 110 and 112 (108 on .com.au). We follow the calculator. It also shows
  Japan's groundwood fixed costs as whole yen (411 and 514; [P] has 411.20 and 513.80).
- [R] says trim size doesn't affect printing cost; [P]'s tables and the calculator price
  large trims higher.
- KDP's "Price Troubleshooting" page gives Sweden's threshold as 98/99 SEK; [R] and the
  calculator say 110.
- With Amazon.com.au as the primary marketplace the calculator refuses standard colour; with
  another primary it still prints an AUD figure for it. [P] has no row: we offer none.
- [E]'s chart lists "8.25 x 11", not a paperback trim; A4 (8.27 × 11.69) isn't in it, so we
  treat A4 as not eligible.

An odd page count is costed as entered, like KDP's calculator and its 333-page example; the
page also shows the even (printed) book's cost. Ours, not KDP's: the Expanded Distribution minimum (cost ÷ 40%,
rounded up). Not modelled: VAT, GST, consumption tax, withholding, exchange rates, hardcover.

