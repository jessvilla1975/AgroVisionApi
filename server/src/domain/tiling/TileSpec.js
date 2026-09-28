export class TileSpec {
  constructor({ size, format }) {
    const parsedSize = Number.parseInt(size, 10);
    this.size = Number.isFinite(parsedSize) && parsedSize > 0 ? parsedSize : 2048;
    this.format = format === 'jpeg' ? 'jpeg' : 'png';
  }
}
