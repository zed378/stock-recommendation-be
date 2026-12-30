# Fonts self-hosted by the frontend

Self-hosted so a visit does not send the visitor's address to a third-party font host. Latin subset only
(Indonesian and English need nothing more). All families are licensed under the SIL Open Font License 1.1.

| File | Family | Source |
|---|---|---|
| `newsreader-display.woff2`, `newsreader-display-italic.woff2` | Newsreader, optical size fixed at 72 (display cut), weight axis only | Google Fonts, `family=Newsreader:ital,opsz,wght@0,72,400..600;1,72,400..500` |
| `inter-latin.woff2` | Inter, variable weight 400 to 700 | Google Fonts, `family=Inter:wght@400..700` |
| `ibm-plex-mono-latin-400-normal.woff2`, `ibm-plex-mono-latin-500-normal.woff2`, `ibm-plex-mono-latin-600-normal.woff2` | IBM Plex Mono, weights 400, 500, 600 | `@fontsource/ibm-plex-mono` 6.0.1 (SIL OFL 1.1) |

`index.css` registers `Inter` and `IBM Plex Mono` for the application. The landing page registers Newsreader
and the same `inter-latin.woff2` file under `AIDSS Display` and `AIDSS Sans` so browsers reuse the cached
Inter binary while keeping the display serif scoped to the landing page.
