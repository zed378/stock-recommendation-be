import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";

const source = new URL("../../design/branding/", import.meta.url);
const target = new URL("../public/branding/", import.meta.url);
mkdirSync(target, { recursive: true });
// Production's Docker context contains frontend/ only. Its checked-in copies
// remain usable there; repository builds refresh them from the selected kit.
if (existsSync(source)) {
  for (const name of readdirSync(source).filter(name => name.endsWith(".svg"))) {
    copyFileSync(new URL(name, source), new URL(name, target));
  }
}
for (const name of ["icon-primary.svg", "icon-reverse.svg", "logo-horizontal.svg", "logo-horizontal-reverse.svg", "favicon.svg", "app-icon.svg", "app-maskable.svg", "social-cover.svg"]) {
  const svg = readFileSync(new URL(name, target), "utf8");
  if (!svg.includes("viewBox=") || /<(?:script|image|foreignObject)\b/i.test(svg)) throw new Error(`Invalid brand master: ${name}`);
}
for (const [alias, name] of Object.entries({ "logo.svg": "logo-horizontal-reverse.svg", "logo-symbol.svg": "icon-reverse.svg", "logo-icon.svg": "favicon.svg", "favicon.svg": "favicon.svg" })) {
  copyFileSync(new URL(name, target), new URL(`../${alias}`, target));
}
console.log("Decision Lens branding synchronized");
