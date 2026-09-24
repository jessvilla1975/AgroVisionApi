export function pixelToCoordinate([x, y], bounds, width, height) {
  const [[minLat, minLon], [maxLat, maxLon]] = bounds;
  return [
    minLon + (Number(x) / Number(width)) * (maxLon - minLon),
    maxLat - (Number(y) / Number(height)) * (maxLat - minLat)
  ];
}

export function detectionsToMapOverlays(detections, bounds, width, height) {
  if (!bounds || !width || !height) return { boxes: [], polygons: [] };

  const boxes = [];
  const polygons = [];
  for (const detection of detections || []) {
    if (detection.polygon_global?.length >= 3) {
      polygons.push({
        color: detection.color,
        className: detection.model_label || detection.class_name,
        points: detection.polygon_global.map((point) =>
          pixelToCoordinate(point, bounds, width, height))
      });
      continue;
    }

    const box = detection.bbox_global;
    if (!box) continue;
    const [minLon, maxLat] = pixelToCoordinate([box.x1, box.y1], bounds, width, height);
    const [maxLon, minLat] = pixelToCoordinate([box.x2, box.y2], bounds, width, height);
    boxes.push({
      bounds: [minLon, minLat, maxLon, maxLat],
      color: detection.color || '#e6194b',
      className: detection.model_label || detection.class_name || ''
    });
  }
  return { boxes, polygons };
}

export function buildClassLegend(detections) {
  const classes = new Map();
  for (const detection of detections || []) {
    const label = detection.model_label || detection.class_name || 'Sin etiqueta';
    if (!classes.has(label)) {
      classes.set(label, detection.color || '#e6194b');
    }
  }
  return [...classes.entries()].map(([name, color]) => ({ name, color }));
}
