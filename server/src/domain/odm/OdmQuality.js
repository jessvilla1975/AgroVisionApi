export const ODM_QUALITY_PRESETS = {
  alta: {
    label: 'Alta',
    odmArgs: [
      '--dsm', '--dtm',
      '--orthophoto-resolution', '2',
      '--pc-quality', 'high',
      '--feature-quality', 'high'
    ]
  },
  media: {
    label: 'Media',
    odmArgs: [
      '--dsm', '--dtm',
      '--orthophoto-resolution', '5',
      '--pc-quality', 'medium',
      '--feature-quality', 'medium'
    ]
  },
  rapida: {
    label: 'Rápida',
    odmArgs: ['--fast-orthophoto']
  }
};

export function listOdmQualities() {
  return Object.entries(ODM_QUALITY_PRESETS).map(([id, preset]) => ({
    id,
    label: preset.label
  }));
}

export function resolveOdmQuality(raw) {
  const key = String(raw || '').trim().toLowerCase();
  if (!key) return 'alta';
  if (!ODM_QUALITY_PRESETS[key]) {
    const error = new Error('Calidad no válida');
    error.valid = Object.keys(ODM_QUALITY_PRESETS);
    throw error;
  }
  return key;
}
