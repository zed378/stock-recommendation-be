# AIDSS / Decision Lens

Direction 03, selected by the owner on 31 December 2026.

The two opposing arcs represent viewpoints examined together. The central diamond
represents a considered decision. Forest, ivory, teal and champagne connect the
symbol to the current AIDSS public-surface palette.

## Pick the right file

- Product header, email signature: logo-horizontal.svg (or the reverse file on dark).
- Standalone symbol: icon-primary.svg, or icon-reverse.svg on dark surfaces.
- Browser tab: favicon.svg.
- App launcher: app-icon.svg; app-maskable.svg is the full-square safe-zone source.
- Social profile: avatar.svg. Social preview: social-cover.svg, 1200 by 630.
- Print, stamp, engraving: icon-black.svg or icon-white.svg.
- Title pages and square placements: logo-stacked.svg or its reverse version.
- Research cover: report-cover.svg. Full identity sheet: brandboard.svg.

## Production notes

The 13 logo/symbol assets use vector paths and require no fonts. Three presentation
templates (brandboard, social cover, report cover) retain editable live type in
Newsreader, Inter and IBM Plex Mono, with system fallbacks. Outline presentation
text in a design tool before a final print run.

Keep at least one quarter of the visible symbol width clear on every side.
Preserve proportions and negative space. Inspect favicon.svg at 16-32 pixels.
Use supplied reverse artwork on dark surfaces. Do not add shadows or gradients.

App SVGs are masters: export any PNG sizes required by the chosen destination.
SVG colours use sRGB; proof physical print output for the chosen printing process.
No market or research data is present in the cover templates.

The kit is integrated into the local frontend, browser/app metadata, social preview, PDF export and repository README. See [implementation and verification](../../MEMORY/records/2026-12-31-public-revamp-and-branding.md). This work does not claim a production deployment.

Repository dev/build runs `frontend/scripts/sync-branding.mjs`. It refreshes the served SVG copies and legacy logo URLs from this directory. After changing masters, follow the local PNG render/rebuild procedure in [the public-page guide](../../frontend/src/landing/README.md), then commit the generated outputs. The frontend Docker context uses those checked-in assets and does not require Chrome or this design directory.
