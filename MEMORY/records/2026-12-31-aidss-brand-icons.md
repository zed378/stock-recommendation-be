# AIDSS brand icons — Decision Lens selected

**Date:** 2026-12-31
**Task:** Owner-requested SVG branding exploration; no Trader task dependency
**Author:** Codex
**Status:** Local deliverables prepared and checked. Owner selected direction 03.

## What Changed

Created three original symbol directions, now archived in design/aidss-icon-options/:
Aperture A, Evidence Layers and Decision Lens. The owner said they preferred number 3
in this conversation; Decision Lens is recorded as the selected direction.

Each direction has 16 SVGs: primary, reverse, black and white symbols; browser favicon;
rounded app, maskable and avatar sources; horizontal and stacked lockups with reverse
versions; outlined wordmark; social cover; report cover; and a brand board. A comparison
sheet brings the total to 49 SVG files. The selected ZIP has 16 SVGs and a usage guide.
The full ZIP, local interactive gallery, original exports and original Python
generator are also included. Decision Lens masters were subsequently moved to
design/branding/ for integration. Gallery asset and colour-switch links now use
that canonical directory; the ZIPs preserve the original artwork delivery.

The marks use the project's existing public-surface forest, ivory, teal and champagne
palette. The name uses outlined Inter Medium. The owner-selected lens has two opposing
arcs and a central diamond, intended to express examining evidence before deciding.
This is a design interpretation, not a user-research result.

An editable Figma review file contains the three directions, comparison, brand boards,
social covers and the selected report cover:
https://www.figma.com/design/u06jpu5QhaLMe4KcVtyqmB

Figma version: 2439145270329166154. Three vector-generation calls consumed Figma AI
credits. No application logo, favicon or source component was replaced by this task.
Existing frontend revamp changes in the worktree were preserved.

## Verification

- Ran the original sources/build-kit.py before the selected artwork was moved.
  All 49 SVGs parsed as XML, contained valid view boxes and positive dimensions, and
  had no bitmap, script, external asset, filter or gradient dependencies.
- All 39 production logo/symbol files use closed vector paths and no live text.
  The 10 presentation SVGs retain editable type with fallback font families.
- Validated every gallery download link and the maskable artwork's conservative
  central 80-percent diameter safe-circle bounds. Results are in validation.json.
- Inspected Figma renders of the original symbols, comparison sheet, selected brand
  board including the small-size row, and selected social/report covers. No clipping
  or text overlap was visible in those rendered sheets.
- Used Python zipfile.testzip() on both ZIPs; both passed. The selected ZIP has exactly
  17 entries: 16 SVGs plus USAGE.md.

No runtime or trading code changed; no exchange calls, deployment, database access,
credentials, risk parameters or model-generated order fields were involved.

## What Was Not Determined

The gallery's colour-switch controls were not exercised in a live browser. Its asset
links and SVG structure were validated locally and the artwork was visually inspected
in Figma. Physical print reproduction, embroidery/engraving tolerances, trademark
clearance, destination-specific raster export requirements and app-store acceptance
were not tested. The presentation SVGs need their live type outlined/proofed for final
print production. No application rollout is claimed.

## Links

- Deliverables: ../../design/aidss-icon-options/index.html
- Selected kit: ../../design/aidss-icon-options/aidss-decision-lens.zip
- Usage: ../../design/branding/USAGE.md
