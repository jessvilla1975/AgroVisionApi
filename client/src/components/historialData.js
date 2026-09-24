/* =====================================================================
   Historial y Trazabilidad Agronómica — Acceso a datos REALES
   ---------------------------------------------------------------------
   Toma la información directamente de los proyectos existentes y de los
   módulos actualmente operativos: Piedras y Despoblación.
   No se usan datos de demostración.
   ===================================================================== */

export const API = 'http://localhost:4000/api';

/* Módulos operativos hoy en la plataforma. */
export const MODULE_META = {
  piedras: { label: 'Piedras', color: '#b38a58', unit: 'detecciones' },
  despoblacion: { label: 'Despoblación', color: '#ff3b30', unit: '% área' },
};

export const MODULE_KEYS = Object.keys(MODULE_META);

/* Estado de un resultado por módulo/proyecto. */
export const RESULT_STATUS = {
  completado: { label: 'Con datos', cls: 'ok' },
  pendiente: { label: 'Sin ejecutar', cls: 'pending' },
};

/* Trazabilidad — cadena SIN "Modelo IA". */
export const TRACE_ORDER = [
  'project', 'lote', 'ciclo', 'vuelo', 'ortomosaico',
  'resultados', 'intervenciones', 'decisiones',
];

export const TRACE_LABELS = {
  project: 'Proyecto',
  lote: 'Lote',
  ciclo: 'Ciclo',
  vuelo: 'Vuelo / Captura',
  ortomosaico: 'Ortomosaico',
  resultados: 'Resultados',
  intervenciones: 'Intervenciones',
  decisiones: 'Decisiones',
};

/* -------------------------------------------------------------------
   Lectura de resultados de PIEDRAS de un proyecto.
   Devuelve null si el módulo no se ha ejecutado.
   ------------------------------------------------------------------- */
async function fetchStones(project) {
  try {
    const r = await fetch(`${API}/projects/${project}/detection/stones`);
    if (!r.ok) return null;
    const d = await r.json();
    const dets = Array.isArray(d.detections) ? d.detections : [];
    const total = Number(d.total_detections ?? dets.length ?? 0);
    if (total === 0 && dets.length === 0) return null;
    const confs = dets.map((x) => Number(x.confidence)).filter((n) => !Number.isNaN(n));
    const avgConf = confs.length ? confs.reduce((s, c) => s + c, 0) / confs.length : null;
    const tiles = new Set(dets.map((x) => x.tile)).size;
    return { total, avgConf, tiles };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------
   Lectura de resultados de DESPOBLACIÓN de un proyecto.
   Devuelve null si el módulo no se ha ejecutado (sin área analizada).
   ------------------------------------------------------------------- */
async function fetchDespoblacion(project) {
  try {
    const r = await fetch(`${API}/projects/${project}/detection/despoblacion`);
    if (!r.ok) return null;
    const d = await r.json();
    const areas = d.areas_m2 || null;
    const analizada = Number(areas?.analizada || 0);
    if (!areas || analizada <= 0) return null;
    return {
      pct: Number(d.despoblada_pct || 0),
      despoblada_m2: Number(areas.despoblada || 0),
      analizada_m2: analizada,
    };
  } catch {
    return null;
  }
}

/* -------------------------------------------------------------------
   Lista de proyectos + métricas reales de cada módulo.
   ------------------------------------------------------------------- */
export async function fetchProjectsWithMetrics() {
  const res = await fetch(`${API}/projects`);
  if (!res.ok) throw new Error('No se pudo obtener la lista de proyectos');
  const projects = await res.json();

  return Promise.all(
    (projects || []).map(async (p) => {
      const [piedras, despoblacion] = await Promise.all([
        fetchStones(p.name),
        fetchDespoblacion(p.name),
      ]);
      return {
        name: p.name,
        hasImages: !!p.hasImages,
        hasOrtho: !!p.hasOrtho,
        hasPolygons: !!p.hasPolygons,
        piedras,
        despoblacion,
      };
    })
  );
}

/* Valor comparable por métrica (para gráfica e indicadores). */
export function metricValue(project, key) {
  if (key === 'piedras') return project.piedras ? project.piedras.total : null;
  if (key === 'despoblacion') return project.despoblacion ? project.despoblacion.pct : null;
  return null;
}

/* Prioridades de las sugerencias. */
export const PRIORITY_META = {
  alta: { label: 'Prioridad alta', cls: 'high', rank: 0 },
  media: { label: 'Prioridad media', cls: 'mid', rank: 1 },
  baja: { label: 'Prioridad baja', cls: 'low', rank: 2 },
};

/* Umbrales de decisión (ajustables). */
const PIEDRAS_ALTA = 50;
const PIEDRAS_MEDIA = 10;
const DESPOB_SEVERA = 15;
const DESPOB_MODERADA = 5;

/* -------------------------------------------------------------------
   Genera sugerencias accionables a partir de los datos recolectados.
   ------------------------------------------------------------------- */
export function buildRecommendations(projects) {
  const recs = [];
  const add = (r) => recs.push(r);

  for (const p of projects) {
    // Sin ortomosaico: primero generar el insumo base.
    if (!p.hasOrtho) {
      if (p.hasImages) {
        add({
          id: `${p.name}-ortho`, project: p.name, module: 'general', priority: 'media',
          title: 'Generar ortomosaico',
          text: 'Hay imágenes cargadas pero aún no se ha generado el ortomosaico.',
          action: 'Ejecuta el procesamiento fotogramétrico para habilitar la detección.',
        });
      }
      continue;
    }

    // ── Piedras ──
    if (!p.piedras) {
      add({
        id: `${p.name}-piedras-run`, project: p.name, module: 'piedras', priority: 'media',
        title: 'Ejecutar detección de piedras',
        text: 'El ortomosaico está listo pero no se ha corrido la detección de piedras.',
        action: 'Corre el módulo de piedras para inventariar y georreferenciar hallazgos.',
      });
    } else {
      const { total, avgConf } = p.piedras;
      if (total >= PIEDRAS_ALTA) {
        add({
          id: `${p.name}-piedras-alta`, project: p.name, module: 'piedras', priority: 'alta',
          title: 'Programar retiro de piedras',
          text: `Se detectaron ${total} piedras, una densidad alta que puede dañar la maquinaria.`,
          action: 'Prioriza cuadrillas de retiro en las zonas con mayor concentración antes de labrar.',
        });
      } else if (total >= PIEDRAS_MEDIA) {
        add({
          id: `${p.name}-piedras-media`, project: p.name, module: 'piedras', priority: 'media',
          title: 'Planificar limpieza puntual',
          text: `Se detectaron ${total} piedras en el lote.`,
          action: 'Programa retiro localizado en los focos identificados y verifica antes del paso de maquinaria.',
        });
      } else {
        add({
          id: `${p.name}-piedras-baja`, project: p.name, module: 'piedras', priority: 'baja',
          title: 'Nivel de piedras bajo',
          text: `Solo ${total} piedras detectadas.`,
          action: 'Mantén el monitoreo en los próximos vuelos; no requiere acción inmediata.',
        });
      }
      if (avgConf != null && avgConf < 0.4) {
        add({
          id: `${p.name}-piedras-conf`, project: p.name, module: 'piedras', priority: 'media',
          title: 'Verificar detecciones de baja confianza',
          text: `La confianza promedio es ${(avgConf * 100).toFixed(0)}%, relativamente baja.`,
          action: 'Revisa manualmente una muestra o reejecuta con un umbral ajustado antes de decidir.',
        });
      }
    }

    // ── Despoblación ──
    if (!p.despoblacion) {
      add({
        id: `${p.name}-despob-run`, project: p.name, module: 'despoblacion', priority: 'media',
        title: 'Ejecutar detección de despoblación',
        text: 'El ortomosaico está listo pero no se ha analizado la despoblación.',
        action: 'Corre el módulo de despoblación para localizar zonas de baja densidad.',
      });
    } else {
      const pct = p.despoblacion.pct;
      const ha = (p.despoblacion.despoblada_m2 / 10000).toFixed(2);
      if (pct >= DESPOB_SEVERA) {
        add({
          id: `${p.name}-despob-alta`, project: p.name, module: 'despoblacion', priority: 'alta',
          title: 'Planificar resiembra',
          text: `${pct.toFixed(1)}% del área está despoblada (~${ha} ha).`,
          action: 'Prioriza resiembra en las zonas críticas y programa un vuelo de control posterior.',
        });
      } else if (pct >= DESPOB_MODERADA) {
        add({
          id: `${p.name}-despob-media`, project: p.name, module: 'despoblacion', priority: 'media',
          title: 'Evaluar resiembra parcial',
          text: `Despoblación moderada: ${pct.toFixed(1)}% del área (~${ha} ha).`,
          action: 'Evalúa resiembra puntual en los focos y da seguimiento en el siguiente ciclo.',
        });
      } else {
        add({
          id: `${p.name}-despob-baja`, project: p.name, module: 'despoblacion', priority: 'baja',
          title: 'Cobertura saludable',
          text: `Despoblación baja: ${pct.toFixed(1)}% del área.`,
          action: 'Mantén el monitoreo periódico; el lote presenta buena cobertura.',
        });
      }
    }
  }

  // Sugerencia global: lote con mayor despoblación.
  const conDespob = projects.filter((p) => p.despoblacion);
  if (conDespob.length >= 2) {
    const peor = conDespob.reduce((a, b) => (b.despoblacion.pct > a.despoblacion.pct ? b : a));
    add({
      id: 'global-priorizar', project: 'Todos', module: 'general', priority: 'alta',
      title: 'Priorizar intervención global',
      text: `${peor.name} presenta la mayor despoblación (${peor.despoblacion.pct.toFixed(1)}%).`,
      action: 'Asigna primero recursos de resiembra a este proyecto para maximizar el impacto.',
    });
  }

  recs.sort((a, b) => PRIORITY_META[a.priority].rank - PRIORITY_META[b.priority].rank);
  return recs;
}
