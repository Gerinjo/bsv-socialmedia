import { readFile, writeFile } from 'node:fs/promises';
import { initWasm, Resvg } from '@resvg/resvg-wasm';
import { BSV_CHRISTMAS_HEADER_SVG, BSV_LIGHT_HEADER_SVG, BSV_LIGHT_EMAIL_OVERLAY_SVG } from '../../src/christmas-header.mjs';

// The SVG is the source for both the interface and installed app icons.
const assets = new URL('../assets/', import.meta.url);
const icon = await readFile(new URL('social-media-club-suite-icon.svg', assets), 'utf8');
await initWasm(await readFile(new URL('../../node_modules/@resvg/resvg-wasm/index_bg.wasm', assets)));
function renderPng(source, options) {
  const renderer = new Resvg(source, options);
  const rendered = renderer.render();
  try {
    return Buffer.from(rendered.asPng());
  } finally {
    rendered.free();
    renderer.free();
  }
}
for (const size of [192,512]) {
  const png = renderPng(icon,{fitTo:{mode:'width',value:size}});
  await writeFile(new URL(`cashbook-icon-${size}.png`,assets),png);
  if (size === 512) await writeFile(new URL('social-media-club-suite-icon.png',assets),png);
}
export const christmasHeaderPng = renderPng(BSV_CHRISTMAS_HEADER_SVG);
export const legacyLightHeaderPng = renderPng(BSV_LIGHT_HEADER_SVG);
export const lightHeaderPng = renderPng(BSV_LIGHT_EMAIL_OVERLAY_SVG);
