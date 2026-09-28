import path from 'path';
import sharp from 'sharp';

export class OrthophotoPreviewService {
  constructor({ layout }) {
    this.layout = layout;
  }

  async ensurePreview(projectName) {
    const fs = this.layout.fileSystem;
    const orthoPath = this.layout.resolveOrthophotoPath(projectName);
    if (!fs.existsSync(orthoPath)) throw new Error('Ortomosaico no encontrado');

    const previewDir = this.layout.join(projectName, '.preview');
    const previewPath = path.join(previewDir, 'orthophoto_preview.png');
    fs.mkdirSync(previewDir, { recursive: true });

    const shouldRegenerate =
      !fs.existsSync(previewPath) ||
      fs.statSync(previewPath).mtimeMs < fs.statSync(orthoPath).mtimeMs;

    if (shouldRegenerate) {
      const meta = await sharp(orthoPath).metadata();
      const maxDim = 8192;
      const needsResize = meta.width > maxDim || meta.height > maxDim;
      const pipeline = sharp(orthoPath);
      if (needsResize) {
        pipeline.resize({ width: maxDim, height: maxDim, fit: 'inside', withoutEnlargement: true });
      }
      await pipeline.png({ compressionLevel: 1 }).toFile(previewPath);
    }
    return previewPath;
  }
}
