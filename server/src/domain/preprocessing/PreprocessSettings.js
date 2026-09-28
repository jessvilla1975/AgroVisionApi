export const STONES_PREPROCESS_CONFIG = {
  exposure: 0.75,
  contrast: 50,
  saturation: 100,
  intensity: 100,
  hue: 0,
  pipeline: 'piedras',
  outputFormat: 'jpeg',
  steps: {
    lab_l_after_piedras: false,
    otsu_after_lab: false
  }
};

export const DESPOBLACION_PREPROCESS_CONFIG = {
  exposure: 0.75,
  contrast: 0,
  saturation: 100,
  intensity: 100,
  hue: 0,
  pipeline: 'despoblacion',
  outputFormat: 'jpeg',
  steps: {}
};

export function buildPreprocessSettings(body = {}) {
  const settings = {
    exposure: parseFloat(body.exposure ?? 1.0),
    contrast: parseFloat(body.contrast ?? 0),
    saturation: parseFloat(body.saturation ?? 100),
    intensity: parseFloat(body.intensity ?? 100),
    hue: parseFloat(body.hue ?? 0),
    pipeline: body.pipeline || 'none',
    steps: body.steps || {},
    outputFormat: body.outputFormat === 'png' ? 'png' : 'jpeg'
  };
  if (settings.pipeline === 'piedras') {
    settings.steps = { ...settings.steps, lab_l_after_piedras: false, otsu_after_lab: false };
  }
  return settings;
}
