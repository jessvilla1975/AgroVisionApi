import { jsPDF } from 'jspdf';

const PIPELINE_LABELS = {
  none: 'Sin pipeline',
  piedras: 'Piedras',
  malezas: 'Malezas',
  despoblacion: 'Despoblación',
  estres: 'Estrés',
  custom: 'Personalizado'
};

const TASK_LABELS = {
  detection: 'Detección de objetos',
  segmentation: 'Segmentación'
};

const EXG_LABELS = {
  none: 'Ninguno',
  a: 'ExG a',
  b: 'ExG b',
  c: 'ExG c'
};

export function pipelineRows(settings) {
  if (!settings) return [];
  const steps = settings.steps || {};
  const exposure = Math.round(Number(settings.exposure ?? 1) * 100);
  return [
    ['Pipeline', PIPELINE_LABELS[settings.pipeline] || settings.pipeline || 'Sin pipeline'],
    ['Exposición', `${exposure}%`],
    ['Contraste', String(settings.contrast ?? 0)],
    ['Saturación', `${settings.saturation ?? 100}%`],
    ['Intensidad', `${settings.intensity ?? 100}%`],
    ['Tono', `${settings.hue ?? 0}°`],
    ['Formato', settings.outputFormat === 'png' ? 'PNG' : 'JPEG'],
    ['Vista ExG', EXG_LABELS[steps.exg_view] || steps.exg_view || 'Ninguno'],
    ['Quitar surcos', steps.quitar_surcos ? 'Sí' : 'No']
  ];
}

function tilePosition(name, detection) {
  const row = Number(detection?.row);
  const col = Number(detection?.col);
  if (row > 0 && col > 0) return { row, col };
  const match = /tile_r(\d+)_c(\d+)/i.exec(String(name || ''));
  if (!match) return { row: null, col: null };
  return { row: Number(match[1]), col: Number(match[2]) };
}

function summarizeGroup(detections) {
  const byClass = new Map();
  const byTile = new Map();
  for (const detection of detections) {
    const className = detection.class_name || detection.model_label || 'Sin clase';
    byClass.set(className, (byClass.get(className) || 0) + 1);
    const tile = detection.tile || 'Sin tesela';
    const position = tilePosition(tile, detection);
    const entry = byTile.get(tile) || {
      tile,
      count: 0,
      row: position.row,
      col: position.col,
      color: detection.color || ''
    };
    entry.count += 1;
    byTile.set(tile, entry);
  }
  const classes = [...byClass.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const tiles = [...byTile.values()].sort((a, b) => b.count - a.count || a.tile.localeCompare(b.tile));
  return {
    classes,
    topTile: tiles[0] || null,
    topTiles: tiles.slice(0, 8),
    tilesWithDetections: tiles.length
  };
}

function detectionsForRun(detections, run, runCount) {
  const runKey = run.run_key || '';
  if (runKey) return detections.filter((item) => (item.run_key || '') === runKey);
  if (runCount === 1) return detections;
  const label = run.model_label || run.selected_model_label || run.selected_model || '';
  return detections.filter((item) => item.model_label === label || item.model_id === run.selected_model);
}

export function summarizeDetectionReport(result) {
  const detections = result?.detections || [];
  const sourceRuns = result?.runs?.length ? result.runs : [];
  const runs = sourceRuns.map((run) => {
    const own = detectionsForRun(detections, run, sourceRuns.length);
    const grouped = summarizeGroup(own);
    return {
      runKey: run.run_key || '',
      model: run.model_label || run.selected_model_label || run.selected_model || 'Modelo',
      task: TASK_LABELS[run.selected_task] || run.selected_task || 'Detección de objetos',
      version: run.selected_version || 'Sin versión',
      detections: own.length,
      tilesAnalyzed: Number(run.total_tiles || 0),
      color: run.selected_model_color || own.find((item) => item.color)?.color || '',
      ...grouped
    };
  });
  const grouped = summarizeGroup(detections);
  const highlights = runs.flatMap((run) => run.topTiles
    .filter((tile) => tile.row && tile.col)
    .map((tile) => ({
      row: tile.row,
      col: tile.col,
      tile: tile.tile,
      count: tile.count,
      model: run.model,
      color: run.color || tile.color || '#e6194b'
    })));
  return {
    total: Number(result?.total_detections ?? detections.length) || 0,
    tilesAnalyzed: Number(result?.total_tiles || 0),
    tilesWithDetections: grouped.tilesWithDetections,
    classes: grouped.classes,
    topTile: grouped.topTile,
    topTiles: grouped.topTiles,
    highlights,
    runs
  };
}

function hexToRgb(color) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(color || ''));
  if (!match) return [230, 25, 75];
  const value = Number.parseInt(match[1], 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function paintTileHighlights(ctx, width, height, highlights, grid) {
  const sourceWidth = Number(grid?.sourceWidth);
  const sourceHeight = Number(grid?.sourceHeight);
  const tileSize = Number(grid?.tileSize);
  if (!highlights?.length || !sourceWidth || !sourceHeight || !tileSize) return;
  const groups = new Map();
  for (const item of highlights) {
    const key = `${item.row}:${item.col}`;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(item);
  }
  const scaleX = width / sourceWidth;
  const scaleY = height / sourceHeight;
  const line = Math.max(4, Math.round(width / 180));
  for (const items of groups.values()) {
    items.forEach((item, index) => {
      const originX = (item.col - 1) * tileSize;
      const originY = (item.row - 1) * tileSize;
      const boxWidth = Math.min(tileSize, sourceWidth - originX);
      const boxHeight = Math.min(tileSize, sourceHeight - originY);
      if (boxWidth <= 0 || boxHeight <= 0) return;
      const inset = index * (line + 3);
      const x = originX * scaleX + inset;
      const y = originY * scaleY + inset;
      const w = boxWidth * scaleX - inset * 2;
      const h = boxHeight * scaleY - inset * 2;
      if (w < 4 || h < 4) return;
      const [red, green, blue] = hexToRgb(item.color);
      ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, 0.28)`;
      ctx.strokeStyle = `rgb(${red}, ${green}, ${blue})`;
      ctx.lineWidth = line;
      ctx.fillRect(x, y, w, h);
      ctx.strokeRect(x, y, w, h);
    });
  }
}

function fitBox(image, maxWidth, maxHeight) {
  const ratio = image.width / image.height;
  let width = maxWidth;
  let height = width / ratio;
  if (height > maxHeight) {
    height = maxHeight;
    width = height * ratio;
  }
  return { width, height };
}

function formatCoord(value, latitude) {
  const hemisphere = latitude
    ? (value >= 0 ? 'N' : 'S')
    : (value >= 0 ? 'E' : 'O');
  return `${Math.abs(Number(value)).toFixed(5)}° ${hemisphere}`;
}

function brandMark() {
  const canvas = document.createElement('canvas');
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#e7f6ef';
  ctx.beginPath();
  ctx.roundRect(4, 4, 120, 120, 28);
  ctx.fill();
  ctx.strokeStyle = '#0c8f63';
  ctx.lineWidth = 8;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const scale = 128 / 24;
  const stroke = (coords) => {
    ctx.beginPath();
    coords.forEach(([x, y], index) => {
      const px = x * scale;
      const py = y * scale;
      if (index === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.stroke();
  };
  stroke([[12, 2], [2, 7], [12, 12], [22, 7], [12, 2]]);
  stroke([[2, 12], [12, 17], [22, 12]]);
  stroke([[2, 17], [12, 22], [22, 17]]);
  return canvas.toDataURL('image/png');
}

async function imageForPdf(url, paint) {
  if (!url) return null;
  const response = await fetch(url);
  if (!response.ok) return null;
  const bitmap = await createImageBitmap(await response.blob());
  const maxWidth = 1400;
  const scale = Math.min(1, maxWidth / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  paint?.(ctx, canvas.width, canvas.height);
  bitmap.close?.();
  return {
    dataUrl: canvas.toDataURL('image/jpeg', 0.82),
    width: canvas.width,
    height: canvas.height
  };
}

export async function downloadDetectionReport({
  project,
  previewUrl,
  settings,
  summary,
  tileUrl,
  bounds,
  tileSize,
  sourceWidth,
  sourceHeight
}) {
  const [ortho, ...runTiles] = await Promise.all([
    imageForPdf(previewUrl, (ctx, width, height) => {
      paintTileHighlights(ctx, width, height, summary.highlights, {
        sourceWidth,
        sourceHeight,
        tileSize
      });
    }),
    ...(summary.runs || []).map((run) => imageForPdf(run.tileUrl || tileUrl))
  ]);
  const doc = new jsPDF({ unit: 'mm', format: 'a4' });
  const margin = 14;
  const pageWidth = 210;
  const pageHeight = 297;
  const contentWidth = pageWidth - margin * 2;
  let y = 28;
  const ink = [23, 36, 28];
  const green = [12, 143, 99];
  const paper = [244, 247, 242];
  const line = [214, 224, 214];
  const logo = brandMark();

  function ensure(height) {
    if (y + height <= pageHeight - 16) return;
    doc.addPage();
    paintHeader();
    y = 28;
  }

  function paintHeader() {
    doc.addImage(logo, 'PNG', margin, 8, 12, 12);
    doc.setTextColor(...green);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(16);
    doc.text('AgroVision', margin + 15, 16);
    doc.setTextColor(90, 104, 94);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.text('Informe de detección', pageWidth - margin, 12.2, { align: 'right' });
    doc.text(String(project), pageWidth - margin, 17.2, { align: 'right' });
    doc.setDrawColor(...green);
    doc.setLineWidth(0.6);
    doc.line(margin, 23, pageWidth - margin, 23);
  }

  function heading(text) {
    ensure(16);
    y += 4;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(...green);
    doc.text(text, margin, y);
    y += 2.4;
    doc.setDrawColor(...green);
    doc.setLineWidth(0.4);
    doc.line(margin, y, margin + Math.min(contentWidth, doc.getTextWidth(text) + 1), y);
    y += 6;
  }

  function paragraph(text) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(80, 92, 82);
    const lines = doc.splitTextToSize(String(text), contentWidth);
    ensure(lines.length * 4.6 + 2);
    doc.text(lines, margin, y);
    y += lines.length * 4.6 + 2;
  }

  function cellText(value, width) {
    const lines = doc.splitTextToSize(String(value), Math.max(8, width - 6));
    return lines[0] || '';
  }

  function drawTable(columnTitles, body, widths) {
    const rowHeight = 10;
    const tableHeight = rowHeight * (body.length + (columnTitles ? 1 : 0));
    ensure(tableHeight + 2);
    const tableTop = y;
    let cursor = margin;
    if (columnTitles) {
      doc.setFillColor(...green);
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
      doc.setTextColor(255, 255, 255);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(9);
      columnTitles.forEach((title, index) => {
        doc.text(cellText(title, widths[index]), cursor + 3, y + 6.4);
        cursor += widths[index];
      });
      y += rowHeight;
    }
    body.forEach((row, rowIndex) => {
      doc.setFillColor(...(rowIndex % 2 === 0 ? paper : [255, 255, 255]));
      doc.rect(margin, y, contentWidth, rowHeight, 'F');
      cursor = margin;
      row.forEach((cell, index) => {
        doc.setFont('helvetica', index === 0 ? 'bold' : 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(...ink);
        doc.text(cellText(cell, widths[index]), cursor + 3, y + 6.4);
        cursor += widths[index];
      });
      y += rowHeight;
    });
    doc.setDrawColor(...line);
    doc.setLineWidth(0.2);
    doc.rect(margin, tableTop, contentWidth, tableHeight);
    cursor = margin;
    widths.slice(0, -1).forEach((width) => {
      cursor += width;
      doc.line(cursor, tableTop, cursor, tableTop + tableHeight);
    });
    for (let row = 1; row < body.length + (columnTitles ? 1 : 0); row += 1) {
      const lineY = tableTop + row * rowHeight;
      doc.line(margin, lineY, margin + contentWidth, lineY);
    }
    y += 5;
  }

  function cornerLabel(lines, x, top, align) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(70, 88, 74);
    lines.forEach((text, index) => {
      doc.text(text, x, top + index * 3.4, { align });
    });
  }

  function drawGeoFrame(image) {
    const fitted = fitBox(image, contentWidth, 78);
    const topGutter = 20;
    const bottomGutter = 18;
    const frameHeight = topGutter + fitted.height + bottomGutter;
    ensure(frameHeight + 4);
    const frameTop = y;
    const imageX = margin + (contentWidth - fitted.width) / 2;
    const imageY = frameTop + topGutter;
    doc.setFillColor(...paper);
    doc.roundedRect(margin, frameTop, contentWidth, frameHeight, 2, 2, 'F');
    const northX = margin + contentWidth / 2;
    const northY = frameTop + 5.5;
    doc.setDrawColor(...green);
    doc.setLineWidth(0.45);
    doc.line(northX, northY + 1.6, northX, northY - 2.2);
    doc.line(northX, northY - 2.2, northX - 1.2, northY - 0.4);
    doc.line(northX, northY - 2.2, northX + 1.2, northY - 0.4);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7);
    doc.setTextColor(...green);
    doc.text('N', northX + 2.6, northY + 0.6);
    doc.addImage(image.dataUrl, 'JPEG', imageX, imageY, fitted.width, fitted.height);
    doc.setDrawColor(...green);
    doc.setLineWidth(0.35);
    doc.rect(imageX, imageY, fitted.width, fitted.height);
    if (Array.isArray(bounds) && bounds.length === 2) {
      const [[minLat, minLon], [maxLat, maxLon]] = bounds;
      cornerLabel(
        [formatCoord(maxLat, true), formatCoord(minLon, false)],
        imageX,
        imageY - 7.2,
        'left'
      );
      cornerLabel(
        [formatCoord(maxLat, true), formatCoord(maxLon, false)],
        imageX + fitted.width,
        imageY - 7.2,
        'right'
      );
      cornerLabel(
        [formatCoord(minLat, true), formatCoord(minLon, false)],
        imageX,
        imageY + fitted.height + 4.4,
        'left'
      );
      cornerLabel(
        [formatCoord(minLat, true), formatCoord(maxLon, false)],
        imageX + fitted.width,
        imageY + fitted.height + 4.4,
        'right'
      );
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7.5);
      doc.setTextColor(70, 88, 74);
      doc.text('WGS 84 · EPSG:4326', margin + contentWidth / 2, frameTop + frameHeight - 3.4, { align: 'center' });
    }
    y = frameTop + frameHeight + 6;
    drawHighlightLegend(summary.highlights);
  }

  function drawHighlightLegend(highlights) {
    const models = [];
    for (const item of highlights || []) {
      if (models.some((model) => model.model === item.model)) continue;
      models.push(item);
    }
    if (!models.length) return;
    ensure(10);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(80, 92, 82);
    doc.text('Teselas con más detecciones, en el color de cada modelo', margin, y + 3);
    y += 6;
    let x = margin;
    models.forEach((model) => {
      const [red, greenColor, blue] = hexToRgb(model.color);
      const label = model.model;
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      const labelWidth = doc.getTextWidth(label);
      if (x + 8 + labelWidth > margin + contentWidth) {
        x = margin;
        y += 6;
      }
      doc.setFillColor(red, greenColor, blue);
      doc.roundedRect(x, y, 4, 4, 0.6, 0.6, 'F');
      doc.setTextColor(...ink);
      doc.text(label, x + 6, y + 3.2);
      x += 10 + labelWidth;
    });
    y += 8;
  }

  function drawCards(cards) {
    const gap = 4;
    const cardHeight = 20;
    const cardWidth = (contentWidth - gap * (cards.length - 1)) / cards.length;
    ensure(cardHeight + 4);
    cards.forEach(([value, label], index) => {
      const x = margin + index * (cardWidth + gap);
      doc.setFillColor(...paper);
      doc.setDrawColor(...line);
      doc.setLineWidth(0.25);
      doc.roundedRect(x, y, cardWidth, cardHeight, 2, 2, 'FD');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(16);
      doc.setTextColor(...green);
      doc.text(String(value), x + 4, y + 8.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(80, 92, 82);
      const labelLines = doc.splitTextToSize(String(label), cardWidth - 8);
      doc.text(labelLines.slice(0, 2), x + 4, y + 13.5);
    });
    y += cardHeight + 8;
  }

  function bars(title, items, labelOf) {
    heading(title);
    if (!items.length) {
      paragraph('No hay datos para graficar.');
      return;
    }
    const max = Math.max(...items.map((item) => labelOf(item).count), 1);
    items.forEach((item) => {
      ensure(14);
      const { label, count } = labelOf(item);
      const countLabel = String(count);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8.5);
      const countWidth = doc.getTextWidth(countLabel) + 3;
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(...ink);
      const name = doc.splitTextToSize(String(label), Math.max(20, contentWidth - countWidth - 4))[0] || '';
      doc.text(name, margin, y + 3.2);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(...green);
      doc.text(countLabel, margin + contentWidth, y + 3.2, { align: 'right' });
      const barY = y + 5;
      doc.setFillColor(231, 238, 230);
      doc.roundedRect(margin, barY, contentWidth, 3.2, 1, 1, 'F');
      doc.setFillColor(...green);
      doc.roundedRect(margin, barY, Math.max(2, contentWidth * (count / max)), 3.2, 1, 1, 'F');
      y += 12;
    });
  }

  paintHeader();
  doc.setTextColor(90, 104, 94);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(new Date().toLocaleString('es-CO', { dateStyle: 'long', timeStyle: 'short' }), margin, y);
  y += 7;

  function drawFittedImage(image) {
    const fitted = fitBox(image, contentWidth - 8, 100);
    const pad = 4;
    const blockHeight = fitted.height + pad * 2;
    ensure(blockHeight + 2);
    const x = margin + (contentWidth - (fitted.width + pad * 2)) / 2;
    doc.setFillColor(...paper);
    doc.roundedRect(x, y, fitted.width + pad * 2, blockHeight, 2, 2, 'F');
    doc.addImage(image.dataUrl, 'JPEG', x + pad, y + pad, fitted.width, fitted.height);
    doc.setDrawColor(...green);
    doc.setLineWidth(0.3);
    doc.rect(x + pad, y + pad, fitted.width, fitted.height);
    y += blockHeight + 8;
  }

  function drawRun(run, tile) {
    heading(run.model);
    drawTable(null, [
      ['Tarea', run.task],
      ['Versión', run.version]
    ], [58, contentWidth - 58]);
    if (summary.runs.length > 1) {
      drawCards([
        [run.detections, 'Detecciones'],
        [run.tilesWithDetections, 'Teselas con detecciones'],
        [run.tilesAnalyzed, 'Teselas analizadas']
      ]);
    }
    bars('Detecciones por clase', run.classes, (item) => ({ label: item.name, count: item.count }));
    bars('Teselas con más detecciones', run.topTiles, (item) => ({ label: item.tile, count: item.count }));
    heading('Tesela con mayor detección');
    if (run.topTile && tile) {
      paragraph(`${run.topTile.tile} · ${run.topTile.count} detecciones`);
      drawFittedImage(tile);
    } else {
      paragraph('No hay una tesela para mostrar.');
    }
  }

  heading('Ortomosaico georreferenciado');
  if (ortho) drawGeoFrame(ortho);
  else paragraph('Este proyecto no tiene ortomosaico.');

  heading('Cantidad de detecciones');
  if (!summary.runs.length) paragraph('Todavía no hay una detección guardada.');
  else {
    const tilesAnalyzed = Math.max(...summary.runs.map((run) => Number(run.tilesAnalyzed) || 0), summary.tilesAnalyzed || 0);
    drawCards([
      [summary.total, 'Detecciones'],
      [summary.tilesWithDetections, 'Teselas con detecciones'],
      [tilesAnalyzed, 'Teselas analizadas']
    ]);
    summary.runs.forEach((run, index) => drawRun(run, runTiles[index]));
  }

  heading('Pipeline de preprocesamiento');
  const rows = pipelineRows(settings);
  if (!rows.length) paragraph('Este proyecto no tiene un preprocesamiento guardado.');
  else drawTable(null, rows, [58, contentWidth - 58]);

  doc.save(`${project}_informe_deteccion.pdf`);
}
