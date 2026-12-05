export type Region = { x: number; y: number; width: number; height: number };

export async function capturePage(page: HTMLElement) {
  const { getFontEmbedCSS, toCanvas } = await import('html-to-image');
  await document.fonts.ready;
  const bounds = page.getBoundingClientRect();
  const width = document.documentElement.clientWidth;
  const height = window.innerHeight;
  const scale = Math.min(window.devicePixelRatio || 1, 2);
  const fonts = await getFontEmbedCSS(page, { preferredFontFormat: 'woff2' });
  // MathJax glyph clipping shifts when the browser rasterizes an SVG foreignObject.
  const fontEmbedCSS = fonts + '\nmjx-c { clip-path: none !important; }';
  const full = await toCanvas(page, { pixelRatio: scale, backgroundColor: '#fff', fontEmbedCSS });
  const visible = document.createElement('canvas');
  visible.width = Math.round(width * scale);
  visible.height = Math.round(height * scale);
  const context = visible.getContext('2d');
  if (!context) throw new Error('canvas');
  context.fillStyle = '#fff';
  context.fillRect(0, 0, visible.width, visible.height);
  context.drawImage(full, bounds.left * scale, bounds.top * scale);
  return visible;
}

export function crop(canvas: HTMLCanvasElement, region: Region) {
  const width = Math.max(1, region.width * canvas.width);
  const height = Math.max(1, region.height * canvas.height);
  const scale = Math.min(1, 1400 / Math.max(width, height));
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(width * scale));
  out.height = Math.max(1, Math.round(height * scale));
  const context = out.getContext('2d');
  if (!context) throw new Error('canvas');
  context.drawImage(canvas, region.x * canvas.width, region.y * canvas.height, width, height, 0, 0, out.width, out.height);
  let source = out;
  let png = source.toDataURL('image/png');
  while (png.length > 1_500_000) {
    const smaller = document.createElement('canvas');
    smaller.width = Math.max(1, Math.floor(source.width * .75));
    smaller.height = Math.max(1, Math.floor(source.height * .75));
    const brush = smaller.getContext('2d');
    if (!brush) throw new Error('canvas');
    brush.drawImage(source, 0, 0, smaller.width, smaller.height);
    source = smaller;
    png = source.toDataURL('image/png');
  }
  return png;
}
