function number(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

export function parseReviewCsv(text) {
  const lines = String(text || '').split(/\r?\n/).filter((line) => line.trim());
  if (lines.length < 2) return [];
  const header = lines[0].split(',').map((name) => name.trim());
  return lines.slice(1).map((line) => {
    const values = line.split(',');
    const row = {};
    header.forEach((name, index) => {
      row[name] = values[index] === undefined ? '' : values[index].trim();
    });
    const aciertos = number(row.aciertos);
    const falsos = number(row.falsos);
    const noVistas = number(row.no_vistas);
    return {
      split: row.split || '',
      file: row.archivo || '',
      name: row.recorte_original || row.archivo || '',
      labels: number(row.etiquetas),
      aciertos,
      falsos,
      noVistas,
      image: row.imagen || '',
      kinds: [
        aciertos > 0 ? 'aciertos' : null,
        falsos > 0 ? 'falsos' : null,
        noVistas > 0 ? 'no_vistas' : null
      ].filter(Boolean)
    };
  }).filter((row) => row.image);
}

export function summarizeReview(images) {
  return {
    exists: images.length > 0,
    images: images.length,
    aciertos: images.reduce((sum, row) => sum + row.aciertos, 0),
    falsos: images.reduce((sum, row) => sum + row.falsos, 0),
    noVistas: images.reduce((sum, row) => sum + row.noVistas, 0),
    withAciertos: images.filter((row) => row.aciertos > 0).length,
    withFalsos: images.filter((row) => row.falsos > 0).length,
    withNoVistas: images.filter((row) => row.noVistas > 0).length
  };
}
