import path from 'path';
import sharp from 'sharp';

export class CombinedTileComposer {
  constructor({ layout, store }) {
    this.layout = layout;
    this.store = store;
  }

  async compose(projectName, filename) {
    const safeName = path.basename(filename);
    const originalTile = this.layout.join(projectName, 'poligonos', safeName);
    if (!this.layout.exists(originalTile)) return null;

    const combined = this.store.readCombined(projectName);
    const detections = combined.detections.filter((item) => item.tile === safeName);
    if (!detections.length) return null;

    const metadata = await sharp(originalTile).metadata();
    const width = metadata.width;
    const height = metadata.height;
    const escapeXml = (value) => String(value)
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&apos;');
    const validColor = (value) => (/^#[0-9a-fA-F]{6}$/.test(value || '') ? value : '#e6194b');

    const shapes = [];
    const labels = [];
    for (const detection of detections) {
      const color = validColor(detection.color);
      const polygon = detection.polygon_tile || [];
      const box = detection.bbox_tile;
      if (polygon.length >= 3) {
        const points = polygon
          .map((point) => `${Number(point[0]).toFixed(1)},${Number(point[1]).toFixed(1)}`)
          .join(' ');
        shapes.push(
          `<polygon points="${points}" fill="${color}" fill-opacity="0.32" ` +
          `stroke="${color}" stroke-width="1"/>`
        );
      } else if (box) {
        shapes.push(
          `<rect x="${box.x1}" y="${box.y1}" width="${Math.max(1, box.x2 - box.x1)}" ` +
          `height="${Math.max(1, box.y2 - box.y1)}" fill="none" ` +
          `stroke="${color}" stroke-width="1"/>`
        );
      }
      if (box) {
        const text = `${detection.model_label || detection.class_name || 'Modelo'} ` +
          `${Number(detection.confidence || 0).toFixed(2)}`;
        const labelWidth = Math.max(54, text.length * 6.6 + 10);
        const labelX = Math.max(1, Math.min(Number(box.x1), width - labelWidth - 1));
        const labelY = Math.max(1, Number(box.y1) - 18);
        labels.push(
          `<rect x="${labelX}" y="${labelY}" width="${labelWidth}" height="17" ` +
          `rx="3" fill="${color}" fill-opacity="0.94"/>` +
          `<text x="${labelX + 5}" y="${labelY + 12}" fill="#fff" ` +
          `font-family="Arial, sans-serif" font-size="11" font-weight="700">` +
          `${escapeXml(text)}</text>`
        );
      }
    }

    const svg = Buffer.from(
      `<svg width="${width}" height="${height}" xmlns="http://www.w3.org/2000/svg">` +
      `${shapes.join('')}${labels.join('')}</svg>`
    );
    return sharp(originalTile)
      .composite([{ input: svg }])
      .png()
      .toBuffer();
  }
}
