// The 75 × 47 mm sticker is laid out at 8 printer dots per millimetre.
const width = 600;
const height = 376;
const left = 18;
const detailWidth = 354;
const qr = { x: 376, y: 125, size: 214 };
const graphemes = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter() : null;

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let line = '';
  for (const token of text.match(/\s+|[^\s-]+-?|-+/gu) || []) {
    const candidate = (line + token).trimStart();
    if (ctx.measureText(candidate.trimEnd()).width <= maxWidth) {
      line = candidate;
      continue;
    }
    if (line.trim()) lines.push(line.trim());
    line = token.trim();
    if (ctx.measureText(line).width <= maxWidth) continue;
    const characters = graphemes ? Array.from(graphemes.segment(line), part => part.segment) : Array.from(line);
    line = '';
    for (const character of characters) {
      if (line && ctx.measureText(line + character).width > maxWidth) {
        lines.push(line);
        line = '';
      }
      line += character;
    }
  }
  if (line.trim()) lines.push(line.trim());
  return lines;
}

function drawFullName(ctx, fields) {
  const name = [fields.firstName, fields.lastName].filter(Boolean).join(' ').toUpperCase();
  if (!name) return;
  ctx.font = '700 50px StickerRoboto, sans-serif';
  const ink = ctx.measureText(name);
  const inkWidth = ink.actualBoundingBoxLeft + ink.actualBoundingBoxRight;
  const scale = Math.min(1, (width - 2 * left) / (inkWidth || 1));
  ctx.save();
  ctx.translate(width / 2, 36);
  ctx.scale(scale, scale);
  ctx.fillText(name, (ink.actualBoundingBoxLeft - ink.actualBoundingBoxRight) / 2, ink.actualBoundingBoxAscent);
  ctx.restore();
}

function measureDetail(ctx, value, maxHeight, maxSize) {
  if (!value) return null;
  for (let size = maxSize; size >= 5; size--) {
    ctx.font = '700 ' + size + 'px StickerRoboto, sans-serif';
    const lines = wrapText(ctx, value, detailWidth);
    const metrics = ctx.measureText('Hg');
    const lineHeight = Math.ceil((metrics.fontBoundingBoxAscent + metrics.fontBoundingBoxDescent) || size * 1.3);
    if (lines.length * lineHeight > maxHeight && size > 5) continue;
    const ascent = ctx.measureText(lines[0]).actualBoundingBoxAscent;
    const descent = ctx.measureText(lines[lines.length - 1]).actualBoundingBoxDescent;
    return { lines, font: ctx.font, ascent, lineHeight, height: ascent + (lines.length - 1) * lineHeight + descent };
  }
}

function drawDetails(ctx, fields) {
  const blocks = [measureDetail(ctx, fields.company, 65, 36), measureDetail(ctx, fields.title, 135, 32)].filter(Boolean);
  const textHeight = blocks.reduce((sum, block) => sum + block.height, 0);
  const gap = blocks.length === 2 ? Math.min(50, Math.max(0, qr.size - textHeight)) : 0;
  let top = qr.y + (qr.size - textHeight - gap) / 2;
  for (const block of blocks) {
    ctx.font = block.font;
    block.lines.forEach((line, i) => ctx.fillText(line, left, top + block.ascent + i * block.lineHeight));
    top += block.height + gap;
  }
}

export function drawSticker(canvas, fields, qrImage) {
  const bounds = canvas.getBoundingClientRect();
  if (!bounds.width || !bounds.height) return;
  const density = window.devicePixelRatio || 1;
  const pixelWidth = Math.round(bounds.width * density);
  const pixelHeight = Math.round(bounds.height * density);
  if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
  if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(pixelWidth / width, 0, 0, pixelHeight / height, 0, 0);
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = 'black';
  drawFullName(ctx, fields);
  drawDetails(ctx, fields);
  if (qrImage.complete && qrImage.naturalWidth) {
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(qrImage, qr.x, qr.y, qr.size, qr.size);
  }
}
