// Converts the supplied transparent PNG illustrations to WebP, keeping the alpha channel. Usage: node scripts/illustrations-webp.mjs
import sharp from "sharp";
import { readdirSync } from "node:fs";
const src = "design-references/bite/source", out = "public/illustrations/bite";
for (const f of readdirSync(src).filter((f) => f.endsWith(".png"))) {
  const info = await sharp(`${src}/${f}`).resize({ width: 900 }).webp({ quality: 88, alphaQuality: 100, effort: 6 }).toFile(`${out}/${f.replace(".png", ".webp")}`);
  console.log(f, "->", info.width + "x" + info.height, Math.round(info.size / 1024) + " KB", "channels", info.channels);
}
