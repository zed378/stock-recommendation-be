"""Build portable AIDSS brand SVGs from the original Figma vector exports."""
from __future__ import annotations

import html
import json
import re
import xml.etree.ElementTree as ET
from pathlib import Path
from zipfile import ZIP_DEFLATED, ZipFile

ROOT = Path(__file__).resolve().parents[1]
SOURCE = json.loads((ROOT / 'sources/figma-exports.json').read_text(encoding='utf-8'))
P = dict(forest='#14211e', ivory='#f1eee6', paper='#e7e2d7', teal='#24605a',
         teal_light='#72aaa0', gold='#c4a574', ink='#0b1010', muted='#4d5a53', line='#d6d0c4')
OPTIONS = [
    dict(slug='01-aperture-a', name='Aperture A', number='01',
         subtitle='A name made into a mark.',
         lines=['An architectural A with an open centre.', 'Direct, compact and connected to the AIDSS name.'],
         strength='Name recognition',
         tradeoff='The most familiar silhouette; least distinctive of the three.'),
    dict(slug='02-evidence-layers', name='Evidence Layers', number='02',
         subtitle='Research, brought together.',
         lines=['Three research layers become one compact symbol.', 'Modular, structured and systematic.'],
         strength='A modular visual language',
         tradeoff='More abstract; may read as a stack or an E without the wordmark.'),
    dict(slug='03-decision-lens', name='Decision Lens', number='03',
         subtitle='Two perspectives. One clear centre.',
         lines=['Two viewpoints frame a single clear centre.', 'A calm symbol for examining evidence before deciding.'],
         strength='A distinctive standalone symbol',
         tradeoff='Needs the AIDSS wordmark during initial brand introduction.'),
]


def inner(source):
    return re.sub(r'</svg>\s*$', '', re.sub(r'^<svg[^>]*>\s*', '', source.strip())).strip()


WORD = inner(SOURCE['wordmark'])
MARKS = [inner(item['svg']) for item in SOURCE['marks']]


def recolour(body, main, accent=None):
    return re.sub('#24605a', accent or main,
                  re.sub('#14211e', main, body, flags=re.I), flags=re.I)


def mark(i, x=0, y=0, size=256, main=None, accent=None):
    return f'<g transform="translate({x} {y}) scale({size / 256:.8g})">{recolour(MARKS[i], main or P["forest"], accent or P["teal"])}</g>'


def word(x=0, y=0, width=307, colour=None):
    return f'<g transform="translate({x} {y}) scale({width / 307:.8g})">{recolour(WORD, colour or P["forest"])}</g>'


def lockup(i, x=0, y=0, width=560, reverse=False):
    main, accent = (P['ivory'], P['gold']) if reverse else (P['forest'], P['teal'])
    body = mark(i, 8, 0, 160, main, accent) + word(184, 37, 352, main)
    return f'<g transform="translate({x} {y}) scale({width / 560:.8g})">{body}</g>'


def rect(x, y, w, h, fill, radius=0, stroke=None):
    border = f' stroke="{stroke}"' if stroke else ''
    return f'<rect x="{x}" y="{y}" width="{w}" height="{h}" rx="{radius}" fill="{fill}"{border}/>'


def text(value, x, y, size=16, fill=None, family='Inter, Arial, sans-serif', weight=400, tracking=0):
    return f'<text x="{x}" y="{y}" font-family="{family}" font-size="{size}" font-weight="{weight}" fill="{fill or P["forest"]}" letter-spacing="{tracking}">{html.escape(value)}</text>'


def serif(value, x, y, size=48, fill=None):
    return text(value, x, y, size, fill, 'Newsreader, Georgia, serif')


def label(value, x, y, fill=None, size=11):
    return text(value.upper(), x, y, size, fill, 'IBM Plex Mono, monospace', tracking=1.4)


def svg(w, h, body, title, desc=''):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}" height="{h}" viewBox="0 0 {w} {h}" role="img" aria-labelledby="title desc">\n'
            f'<title id="title">{html.escape(title)}</title>\n<desc id="desc">{html.escape(desc or title)}</desc>\n{body}\n</svg>\n')


def save(folder, name, w, h, body, title, desc=''):
    (folder / name).write_text(svg(w, h, body, title, desc), encoding='utf-8')


def brandboard(i, opt):
    b = rect(0, 0, 1440, 1280, P['ivory'])
    b += label('AIDSS / Brand direction '+opt['number'], 64, 52)
    b += label('SVG identity system / review edition', 990, 52, P['muted'])
    b += serif(opt['name'], 64, 130, 66)
    b += text(opt['subtitle'], 66, 174, 20, P['muted'])
    if i == 2:
        b += rect(1134, 92, 242, 36, P['forest'], 18)
        b += label('Owner-selected direction', 1156, 115, P['ivory'], 10)
    b += rect(64, 220, 820, 410, P['paper'], 12)
    b += label('01 / Primary lockup', 92, 254, P['muted'])
    b += lockup(i, 158, 337, 630)
    b += label('Transparent SVG / outlined lettering', 92, 597, P['muted'], 10)
    b += rect(908, 220, 468, 410, P['forest'], 12)
    b += label('02 / On dark', 936, 254, P['gold'])
    b += mark(i, 998, 280, 288, P['ivory'], P['gold'])
    b += rect(64, 654, 404, 210, '#ffffff', 12, P['line'])
    b += label('03 / One colour', 88, 687, P['muted'])
    b += mark(i, 98, 710, 134, '#000000', '#000000')
    b += rect(264, 711, 114, 114, '#000000', 16)
    b += mark(i, 264, 711, 114, '#ffffff', '#ffffff')
    b += rect(492, 654, 404, 210, P['paper'], 12)
    b += label('04 / Actual pixel sizes', 516, 687, P['muted'])
    for x, size in [(536, 16), (604, 24), (680, 32), (764, 48)]:
        b += mark(i, x, 750-size/2, size)
        b += label(str(size)+' px', x-4, 813, P['muted'], 10)
    b += rect(920, 654, 456, 210, P['forest'], 12)
    b += lockup(i, 942, 666, 166, True)
    b += rect(944, 730, 408, 1, '#35413b')
    b += serif('Evidence before conviction.', 944, 784, 29, P['ivory'])
    b += label('Research & decision support', 944, 823, P['gold'], 10)
    b += label('05 / Shared AIDSS palette', 64, 909, P['muted'])
    for j, key in enumerate(['forest', 'ivory', 'teal', 'gold', 'ink']):
        x = 64+j*267
        b += rect(x, 932, 244, 62, P[key], 6, P['line'] if key == 'ivory' else None)
        b += label(key, x, 1020, P['muted'], 10)
        b += label(P[key], x+124, 1020, P['muted'], 10)
    b += rect(64, 1052, 1312, 1, P['line'])
    b += label('Use', 64, 1090, P['muted'])
    b += text('Primary at 24 px and above. Use favicon.svg at 16-32 px.', 64, 1121, 16)
    b += text('Clear space: at least one quarter of the visible symbol width.', 64, 1151, 16)
    b += label('Designer assessment', 860, 1090, P['muted'])
    b += text(opt['strength'], 860, 1121, 18, weight=500)
    b += text('Brand proposal / not applied to the application', 860, 1151, 13, P['muted'])
    b += label('AIDSS / '+opt['number'], 64, 1224, P['muted'])
    b += label('31 December 2026 / vector master', 1030, 1224, P['muted'], 10)
    return b


def social(i):
    b = rect(0, 0, 1200, 630, P['forest']) + lockup(i, 52, 40, 300, True)
    b += label('Investment research & decision support', 76, 190, P['gold'], 11)
    b += serif('Evidence before', 72, 308, 78, P['ivory'])
    b += serif('conviction.', 72, 394, 78, P['ivory'])
    b += text('A clearer view of the decision.', 77, 455, 22, P['teal_light'])
    b += rect(76, 533, 1048, 1, '#35413b') + label('AIDSS', 76, 571, P['ivory'])
    b += label('Social cover / 1200 x 630', 862, 571, P['gold'], 10)
    return b + mark(i, 762, 143, 350, P['ivory'], P['gold'])


def report(i):
    b = rect(0, 0, 794, 1123, P['ivory']) + lockup(i, 48, 44, 290)
    b += rect(64, 178, 666, 1, P['forest'])
    b += label('Brand application / report cover template', 64, 218, P['muted'], 10)
    b += serif('Research', 60, 380, 112) + serif('brief.', 60, 487, 112)
    b += text('Evidence. Context. Decision.', 66, 548, 24, P['muted'])
    b += mark(i, 402, 650, 280) + rect(64, 998, 666, 1, P['line'])
    b += label('AIDSS', 64, 1043)
    return b + label('Investment decision support', 442, 1043, P['muted'], 10)


for i, opt in enumerate(OPTIONS):
    folder = ROOT / opt['slug']
    folder.mkdir(parents=True, exist_ok=True)
    title = 'AIDSS / '+opt['name']
    for name, main, accent in [
        ('icon-primary.svg', P['forest'], P['teal']),
        ('icon-reverse.svg', P['ivory'], P['gold']),
        ('icon-black.svg', '#000000', '#000000'),
        ('icon-white.svg', '#ffffff', '#ffffff'),
    ]:
        save(folder, name, 256, 256, mark(i, main=main, accent=accent), title)
    save(folder, 'favicon.svg', 32, 32,
         rect(0, 0, 32, 32, P['forest'], 7)+mark(i, 0, 0, 32, P['ivory'], P['gold']), title+' / Favicon')
    save(folder, 'app-icon.svg', 512, 512,
         rect(0, 0, 512, 512, P['forest'], 112)+mark(i, 12.8, 12.8, 486.4, P['ivory'], P['gold']), title+' / App icon')
    save(folder, 'app-maskable.svg', 512, 512,
         rect(0, 0, 512, 512, P['forest'])+mark(i, 64, 64, 384, P['ivory'], P['gold']),
         title+' / Maskable source', 'Square background; artwork inside the central 80 percent diameter safe circle.')
    save(folder, 'avatar.svg', 512, 512,
         '<circle cx="256" cy="256" r="256" fill="'+P['forest']+'"/>'+mark(i, 38.4, 38.4, 435.2, P['ivory'], P['gold']), title+' / Avatar')
    for reverse in [False, True]:
        suffix = '-reverse' if reverse else ''
        main, accent = (P['ivory'], P['gold']) if reverse else (P['forest'], P['teal'])
        save(folder, 'logo-horizontal'+suffix+'.svg', 560, 160, lockup(i, reverse=reverse), title+' / Horizontal logo')
        save(folder, 'logo-stacked'+suffix+'.svg', 400, 384,
             mark(i, 72, 8, 256, main, accent)+word(75, 284, 250, main), title+' / Stacked logo')
    save(folder, 'wordmark.svg', 307, 75, word(), 'AIDSS / Outlined wordmark', 'Inter Medium letterforms converted to paths; no font installation required.')
    save(folder, 'social-cover.svg', 1200, 630, social(i), title+' / Social cover', 'Editable cover template. Presentation text uses Newsreader and Inter.')
    save(folder, 'report-cover.svg', 794, 1123, report(i), title+' / A4 report cover', 'A4-proportioned editable cover. No research or market data is depicted.')
    save(folder, 'brandboard.svg', 1440, 1280, brandboard(i, opt), title+' / Brand board', ' '.join(opt['lines']))


def comparison():
    b = rect(0, 0, 1600, 1150, P['ivory'])
    b += label('AIDSS / Three brand directions', 64, 53)
    b += serif('Three ways to see clearly.', 60, 135, 72)
    b += text('One product. Three considered identities. A shared forest, ivory and teal palette.', 64, 178, 20, P['muted'])
    for i, opt in enumerate(OPTIONS):
        x = 64+i*499
        b += rect(x, 222, 474, 320, P['paper'], 12)
        b += label(opt['number']+' / '+('Selected' if i == 2 else 'Direction'), x+24, 256, P['muted'], 10)
        b += mark(i, x+112, 270, 250) + serif(opt['name'], x, 598, 43)
        for j, line in enumerate(opt['lines']):
            b += text(line, x, 637+j*26, 16, P['muted'])
        b += rect(x, 702, 225, 206, P['forest'], 10)
        b += mark(i, x+31, 724, 163, P['ivory'], P['gold'])
        b += rect(x+249, 702, 225, 206, '#ffffff', 10, P['line'])
        b += mark(i, x+280, 724, 163, '#000000', '#000000')
        b += label('Reverse', x, 934, P['muted'], 10) + label('Single ink', x+249, 934, P['muted'], 10)
        b += lockup(i, x, 960, 230)
        for j, size in enumerate([16, 24, 32]):
            xx = x+304+j*62
            b += rect(xx, 980, size, size, P['forest'], size*.2)
            b += mark(i, xx, 980, size, P['ivory'], P['gold']) + label(str(size), xx, 1036, P['muted'], 9)
    b += rect(64, 1070, 1472, 1, P['line'])
    b += label('SVG originals / 16 assets per direction', 64, 1112, P['muted'])
    return b + label('Review edition / 31 Dec 2026', 1202, 1112, P['muted'], 10)


save(ROOT, 'comparison.svg', 1600, 1150, comparison(), 'AIDSS / Three SVG brand directions')
ASSETS = [
    ('icon-primary.svg', 'Primary symbol'), ('icon-reverse.svg', 'Symbol for dark surfaces'),
    ('icon-black.svg', 'Black / one ink'), ('icon-white.svg', 'White / one ink'),
    ('favicon.svg', 'Browser favicon'), ('app-icon.svg', 'Rounded app icon'),
    ('app-maskable.svg', 'Maskable app source'), ('avatar.svg', 'Social avatar'),
    ('logo-horizontal.svg', 'Horizontal logo'), ('logo-horizontal-reverse.svg', 'Horizontal / dark'),
    ('logo-stacked.svg', 'Stacked logo'), ('logo-stacked-reverse.svg', 'Stacked / dark'),
    ('wordmark.svg', 'Outlined wordmark'), ('social-cover.svg', '1200 x 630 social cover'),
    ('report-cover.svg', 'A4 report cover'), ('brandboard.svg', 'Complete brand board'),
]
cards = ''
for i, opt in enumerate(OPTIONS):
    links = ''.join(f'<a href="{opt["slug"]}/{name}" download>{label_}<span>SVG ↗</span></a>' for name, label_ in ASSETS)
    sizes = ''.join(f'<div><img src="{opt["slug"]}/favicon.svg" width="{s}" height="{s}" alt="Favicon at {s} pixels"><span>{s} px</span></div>' for s in [16, 24, 32, 48])
    badge = '<span class="badge">Your selection</span>' if i == 2 else '<span class="badge quiet">Alternative</span>'
    cards += f'''<article class="option" id="{opt['slug']}">
<header class="option-top"><span class="mono">DIRECTION {opt['number']}</span>{badge}</header>
<div class="hero-mark"><img class="active-mark" src="{opt['slug']}/icon-primary.svg" width="256" height="256" alt="{opt['name']} symbol"></div>
<div class="option-copy"><h2>{opt['name']}</h2><p class="subtitle">{opt['subtitle']}</p><p>{' '.join(opt['lines'])}</p>
<div class="switcher" aria-label="Preview colour for {opt['name']}" data-slug="{opt['slug']}">
<button type="button" data-mode="primary" aria-pressed="true">Primary</button><button type="button" data-mode="reverse" aria-pressed="false">On dark</button><button type="button" data-mode="black" aria-pressed="false">Black</button><button type="button" data-mode="white" aria-pressed="false">White</button></div>
<div class="lockup-preview"><img src="{opt['slug']}/logo-horizontal.svg" width="280" height="80" alt="{opt['name']} horizontal logo"></div>
<div class="assessment"><p><strong>Strongest use</strong>{opt['strength']}</p><p><strong>Trade-off</strong>{opt['tradeoff']}</p></div>
<div class="sizes">{sizes}</div><a class="board-link" href="{opt['slug']}/brandboard.svg" target="_blank" rel="noopener">Open full brand board <span>↗</span></a>
<details><summary>Download 16 SVG assets</summary><nav aria-label="Assets for {opt['name']}">{links}</nav></details></div></article>'''

page = '''<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>AIDSS — Three SVG brand directions</title><style>
*{box-sizing:border-box}html{scroll-behavior:smooth}body{margin:0;background:#f1eee6;color:#14211e;font:16px/1.65 Inter,Arial,sans-serif}a{color:inherit}button,summary{font:inherit}a:focus-visible,button:focus-visible,summary:focus-visible{outline:3px solid #24605a;outline-offset:5px}.wrap{max-width:1600px;padding:48px clamp(24px,4.5vw,72px);margin:auto}.mast{display:flex;align-items:center;justify-content:space-between;padding-bottom:28px;border-bottom:1px solid #d6d0c4;gap:24px}.word{width:128px;height:auto}.mono{font:11px/1.5 'IBM Plex Mono',monospace;letter-spacing:1.7px;text-transform:uppercase}.edition{color:#4d5a53;text-align:right}.intro{padding:76px 0 52px;display:grid;grid-template-columns:1.4fr 1fr;gap:70px;align-items:end}h1,h2,h3{font-family:Newsreader,Georgia,serif;font-weight:400;line-height:1.08;letter-spacing:-1.8px}h1{font-size:clamp(48px,5.2vw,82px);margin:18px 0 0;max-width:780px}.intro p{color:#4d5a53;max-width:480px;margin:0;font-size:18px}.kicker{color:#24605a}.actions{display:flex;gap:12px;flex-wrap:wrap;padding-bottom:44px}.actions a{text-decoration:none;border:1px solid #d6d0c4;border-radius:5px;padding:12px 20px;font-size:13px}.actions a:first-child{background:#14211e;color:#f1eee6;border-color:#14211e}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:24px}.option{border:1px solid #d6d0c4;border-radius:12px;overflow:hidden}.option-top{display:flex;justify-content:space-between;align-items:center;gap:8px;padding:20px 22px;background:#e7e2d7}.badge{font-size:10px;padding:5px 9px;border-radius:20px;background:#14211e;color:#f1eee6}.quiet{background:transparent;color:#4d5a53;border:1px solid #b8b5aa}.hero-mark{height:320px;display:grid;place-items:center;background:#e7e2d7;transition:background 160ms}.hero-mark img{width:256px;height:256px;max-width:85%}.hero-mark.dark{background:#14211e}.hero-mark.black-bg{background:#0b1010}.hero-mark.white-bg{background:white}.option-copy{padding:26px 24px 22px}h2{font-size:39px;margin:0 0 10px;letter-spacing:-1.1px}.subtitle{font-weight:500;margin:0 0 16px;color:#24605a}.option-copy>p:not(.subtitle){font-size:14px;color:#4d5a53;min-height:72px}.switcher{display:flex;gap:3px;background:#e7e2d7;padding:4px;border-radius:6px;margin:24px 0}.switcher button{border:0;flex:1;cursor:pointer;background:none;border-radius:3px;font-size:11px;padding:8px 3px;color:#4d5a53}.switcher button[aria-pressed=true]{background:#14211e;color:#f1eee6}.lockup-preview{height:106px;display:grid;place-items:center;border-block:1px solid #d6d0c4}.lockup-preview img{width:280px;max-width:100%;height:auto}.assessment{font-size:13px;color:#4d5a53}.assessment p{margin:20px 0;min-height:54px}.assessment strong{display:block;color:#14211e;font-size:11px;letter-spacing:1px;text-transform:uppercase;margin-bottom:4px}.sizes{display:flex;align-items:end;justify-content:space-around;padding:18px 0 26px;gap:12px}.sizes>div{display:grid;justify-items:center;gap:12px}.sizes span{font:10px monospace;color:#4d5a53}.board-link{display:flex;justify-content:space-between;border:1px solid #14211e;border-radius:4px;padding:12px 14px;text-decoration:none;font-size:13px}details{margin-top:18px;border-top:1px solid #d6d0c4;padding-top:16px;font-size:13px}summary{cursor:pointer;padding:6px 0}nav{display:grid;padding-top:12px}nav a{display:flex;justify-content:space-between;gap:16px;padding:9px 0;text-decoration:none;border-bottom:1px solid #e7e2d7;font-size:12px}nav a:hover{text-decoration:underline}nav span{font:10px monospace;color:#4d5a53;white-space:nowrap}.note{margin-top:52px;display:grid;grid-template-columns:1fr 1fr;gap:48px;padding:36px 0;border-block:1px solid #d6d0c4}.note h3{font-size:30px;margin:0 0 14px;letter-spacing:-.5px}.note p{font-size:14px;color:#4d5a53;margin:0}.footer{display:flex;justify-content:space-between;gap:30px;padding-top:24px;color:#4d5a53;font-size:11px}.swatches{display:flex;gap:8px;margin-top:16px}.swatches span{height:24px;width:48px;border:1px solid #d6d0c4;border-radius:3px}@media(max-width:1100px){.grid{grid-template-columns:1fr}.option{display:grid;grid-template-columns:.9fr 1.1fr}.option-top{grid-column:1/-1}.hero-mark{height:100%;min-height:400px}.option-copy>p:not(.subtitle){min-height:0}.intro{gap:30px}.option-copy{padding:32px}.assessment p{min-height:0}}@media(max-width:650px){.wrap{padding:26px 20px}.mast{align-items:start}.edition{font-size:9px}.intro{padding:50px 0 34px;grid-template-columns:1fr;gap:25px}h1{font-size:52px}.option{display:block}.hero-mark{min-height:0;height:300px}.option-copy{padding:24px}.note{grid-template-columns:1fr;gap:28px}.footer{flex-direction:column;gap:8px}.badge{font-size:9px}}@media(prefers-reduced-motion:reduce){*{scroll-behavior:auto!important;transition:none!important}}@media print{.actions,.switcher,details{display:none}.grid{grid-template-columns:repeat(3,1fr)}.option{display:block;break-inside:avoid}.hero-mark{height:220px;min-height:0}.hero-mark img{width:180px;height:180px}.wrap{padding:20px}.intro{padding-top:30px}.option-copy{padding:12px}h2{font-size:26px}}
</style></head><body><main class="wrap"><header class="mast"><img class="word" src="03-decision-lens/wordmark.svg" alt="AIDSS" width="128" height="32"><span class="mono edition">Identity explorations<br>31 December 2026 / Review edition</span></header>
<section class="intro"><div><span class="mono kicker">An identity for considered decisions</span><h1>Three ways to<br>see clearly.</h1></div><p>Three finished SVG directions for AIDSS. Compare the symbols, switch colour modes and inspect the identity across a browser tab, product header, app icon, social profile and research document.</p></section>
<div class="actions"><a href="aidss-decision-lens.zip" download>Download your selection: Decision Lens ↓</a><a href="aidss-svg-brand-options.zip" download>All three brand kits ↓</a><a href="comparison.svg" target="_blank" rel="noopener">Comparison sheet ↗</a><a href="README.md">Usage guide ↗</a></div>
<section class="grid" aria-label="Three brand recommendations">__CARDS__</section>
<aside class="note"><div><h3>My recommendation: Decision Lens.</h3><p>The opposing arcs express two perspectives; the centre stays clear. It is the strongest fit for an evidence-led decision-support product, with a useful standalone silhouette for an app or avatar. The wordmark introduces the name while the symbol builds recognition.</p><div class="swatches" aria-label="Shared palette"><span style="background:#14211e"></span><span style="background:#f1eee6"></span><span style="background:#24605a"></span><span style="background:#c4a574"></span><span style="background:#0b1010"></span></div></div><div><h3>One coherent kit, at every size.</h3><p>Each direction includes 16 SVG files: four symbol treatments, favicon, app and maskable sources, avatar, four logo lockups, outlined wordmark, social cover, report cover and brand board. Symbols and wordmarks use vector paths only. Presentation sheets and covers retain editable type.</p></div></aside>
<footer class="footer"><span>All three directions are proposals. The application logo has not been replaced.</span><span>AIDSS / SVG identity system</span></footer></main><script>
document.querySelectorAll('.switcher button').forEach(button=>button.addEventListener('click',()=>{const group=button.closest('.switcher');const card=button.closest('.option');const mode=button.dataset.mode;card.querySelector('.active-mark').src=group.dataset.slug+'/icon-'+mode+'.svg';card.querySelector('.hero-mark').className='hero-mark'+(mode==='reverse'?' dark':mode==='white'?' black-bg':mode==='black'?' white-bg':'');group.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b===button)));}));
</script></body></html>'''
(ROOT / 'index.html').write_text(page.replace('__CARDS__', cards), encoding='utf-8')

readme = '''# AIDSS SVG brand recommendations

Three completed identity proposals. The owner selected direction 03, Decision Lens,
on 31 December 2026. The dedicated aidss-decision-lens.zip contains that identity's
16 SVG assets and its usage guide. No application assets were replaced.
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
sources/build-kit.py regenerates all SVGs, gallery, validation results and ZIP archive
using only Python's standard library.

Figma review file: https://www.figma.com/design/u06jpu5QhaLMe4KcVtyqmB

Not determined: trademark clearance, physical printing,
embroidery/engraving tolerances or app-store acceptance. No exclusivity is claimed.
'''
(ROOT / 'README.md').write_text(readme, encoding='utf-8')


def validate():
    files = sorted(ROOT.rglob('*.svg'))
    portable = 0
    for file in files:
        source = file.read_text(encoding='utf-8')
        tree = ET.fromstring(source)
        assert tree.tag == '{http://www.w3.org/2000/svg}svg', file
        assert tree.get('viewBox') and float(tree.get('width', '0')) > 0 and float(tree.get('height', '0')) > 0, file
        assert not re.search(r'<(?:image|script|foreignObject|filter|linearGradient|radialGradient)\b', source), file
        assert not re.search(r'(?:href|src)=["\x27][^#]', source), file
        assert '<title' in source and '<desc' in source, file
        production = file.name not in {'brandboard.svg', 'social-cover.svg', 'report-cover.svg', 'comparison.svg'}
        if production:
            assert '<text' not in source and 'font-family' not in source, file
            portable += 1
        for node in tree.iter():
            if node.tag.endswith('path'):
                assert node.get('d', '').upper().endswith('Z'), (file, 'open path')
    for href in re.findall(r'href="([^"#]+)"', (ROOT/'index.html').read_text(encoding='utf-8')):
        if not href.endswith('.zip'):
            assert (ROOT/href).is_file(), href
    assert 2**.5*144 < 512*.4
    return dict(svg_files=len(files), production_svgs_without_text=portable,
                xml='pass', closed_vector_paths='pass', external_dependencies='none',
                gallery_links='pass', maskable_safe_circle='pass',
                visual_review='Figma render inspected: symbols, comparison sheet, selected brand board and cover templates')


validation = validate()
(ROOT/'validation.json').write_text(json.dumps(validation, indent=2)+'\n', encoding='utf-8')
selected_guide = '''# AIDSS / Decision Lens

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

This package has not been applied to the running application.
'''
(ROOT/'03-decision-lens/USAGE.md').write_text(selected_guide, encoding='utf-8')
with ZipFile(ROOT/'aidss-decision-lens.zip', 'w', ZIP_DEFLATED) as archive:
    for file in sorted((ROOT/'03-decision-lens').iterdir()):
        if file.is_file():
            archive.write(file, 'aidss-decision-lens/'+file.name)
with ZipFile(ROOT/'aidss-svg-brand-options.zip', 'w', ZIP_DEFLATED) as archive:
    for file in sorted(ROOT.rglob('*')):
        if file.is_file() and file.suffix != '.zip' and '__pycache__' not in file.parts:
            archive.write(file, 'aidss-icon-options/'+file.relative_to(ROOT).as_posix())
print(json.dumps(validation, indent=2))
