# AIDSS SVG brand recommendations

Three completed identity proposals. The owner selected direction 03, Decision Lens,
on 31 December 2026. The dedicated aidss-decision-lens.zip contains that identity's
16 SVG assets and its usage guide from the original artwork delivery. The selected
masters now live in ../branding/ and are integrated locally into the application.
Open index.html in a browser; no installation, server or network request is required.

| Direction | Idea | Strongest use | Trade-off |
|---|---|---|---|
| 01 / Aperture A | Architectural initial with an open centre | Direct connection to the name | Most familiar silhouette |
| 02 / Evidence Layers | Research sheets distilled into a stack | Modular visual language | Abstract without the wordmark |
| 03 / Decision Lens | Two viewpoints around one clear centre | Recommended for the evidence-led positioning | Introduce alongside the wordmark |

The recommendation is a design judgement, not a user-research finding.

## Assets in each direction

| Filename | Use |
|---|---|
| icon-primary.svg | Forest and teal symbol on light backgrounds, 24 px and above |
| icon-reverse.svg | Ivory and champagne symbol on dark surfaces |
| icon-black.svg / icon-white.svg | Single-colour printing, stamps, engraving and overlays |
| favicon.svg | SVG browser favicon; inspect at 16, 24 and 32 px |
| app-icon.svg | Rounded 512-unit app tile, ready as a raster export source |
| app-maskable.svg | Full-square source; artwork inside the central 80% diameter circle |
| avatar.svg | Circular social avatar source |
| logo-horizontal.svg / logo-horizontal-reverse.svg | Product headers, email signatures and documents |
| logo-stacked.svg / logo-stacked-reverse.svg | Square layouts, packaging and title pages |
| wordmark.svg | Shared outlined AIDSS lettering |
| social-cover.svg | Editable 1200 by 630 social cover template |
| report-cover.svg | Editable A4-proportioned report cover template |
| brandboard.svg | Identity overview, palette, real size samples and usage |

All 39 production symbols, wordmarks and lockups use closed vector paths and need no fonts.
No SVG contains a bitmap image, script, external asset, linked font, filter or gradient.
The covers, brand boards and comparison sheet retain editable text in Newsreader, Inter
and IBM Plex Mono, with system font fallbacks. Outline their live type in a design tool
and proof the result before a final print run.

## Palette and use

Forest #14211e, ivory #f1eee6, dark teal #24605a, champagne #c4a574 and obsidian #0b1010.
Paper #e7e2d7 and light teal #72aaa0 support the presentation. Colours come from the
project's public-surface design tokens; pure black/white are production treatments.

- Keep clear space of at least one quarter of the visible symbol width on every side.
- Preserve proportions and negative space. Use the supplied reverse files on dark surfaces.
- Prefer favicon.svg at 16-32 px. Use the wordmark when introducing the brand name.
- App SVGs are masters. Export the raster sizes required by each destination before shipping.
- Social and document covers are brand templates. They contain no market or research data.
- SVG colour values are sRGB. A printer must proof/convert output for its printing process.

## Sources and review

The three base symbols were generated as editable vectors with Figma vector generation.
The wordmark uses Inter Medium converted to paths in Figma.
sources/figma-exports.json preserves the original exports.
sources/build-kit.py preserves the original generator using only Python's standard
library. Run it in a separate scratch copy of this archive to reproduce the original
three-directory layout. The checked-in gallery points to ../branding/ for the
selected direction; it must retain those links after any regeneration. The ZIPs are
snapshots of the original artwork delivery. Current production usage is documented
in ../branding/USAGE.md.

Figma review file: https://www.figma.com/design/u06jpu5QhaLMe4KcVtyqmB

Not determined: trademark clearance, physical printing,
embroidery/engraving tolerances or app-store acceptance. No exclusivity is claimed.
