import fs from 'fs';
import multer from 'multer';

export function createUploaders({ layout, config }) {
  const photoUpload = multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => {
        const dest = layout.join(req.params.project, 'images');
        fs.mkdirSync(dest, { recursive: true });
        cb(null, dest);
      },
      filename: (_req, file, cb) => cb(null, file.originalname)
    }),
    limits: { fileSize: config.upload.maxPhotoBytes }
  });

  const orthophotoUpload = multer({
    storage: multer.diskStorage({
      destination: (req, _file, cb) => {
        const dest = layout.join(req.params.project, 'odm_orthophoto');
        fs.mkdirSync(dest, { recursive: true });
        cb(null, dest);
      },
      filename: (_req, _file, cb) => cb(null, 'odm_orthophoto.original.tif')
    }),
    limits: { files: 1, fileSize: config.upload.maxOrthophotoBytes },
    fileFilter: (_req, file, cb) => {
      const valid = /\.(tif|tiff)$/i.test(file.originalname);
      cb(valid ? null : new Error('El ortomosaico debe ser un archivo GeoTIFF (.tif o .tiff)'), valid);
    }
  });

  return { photoUpload, orthophotoUpload };
}
