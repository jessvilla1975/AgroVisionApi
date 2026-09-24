import { useMemo, useState } from 'react';
import { MODULE_META, RESULT_STATUS } from './historialData';
import './InterventionsTable.css';

const PAGE_SIZE = 8;

const COLUMNS = [
  { key: 'project', label: 'Proyecto', sortable: true },
  { key: 'module', label: 'Módulo', sortable: true },
  { key: 'result', label: 'Resultado', sortable: true },
  { key: 'detail', label: 'Detalle', sortable: false },
  { key: 'status', label: 'Estado', sortable: true },
];

/* Construye filas reales: una por (proyecto × módulo operativo). */
function buildRows(projects) {
  const rows = [];
  for (const p of projects) {
    // Piedras
    if (p.piedras) {
      rows.push({
        id: `${p.name}-piedras`,
        project: p.name,
        module: 'piedras',
        status: 'completado',
        resultNum: p.piedras.total,
        result: `${p.piedras.total} detecciones`,
        detail:
          `${p.piedras.tiles} tile(s) con detección` +
          (p.piedras.avgConf != null ? ` · conf. prom. ${(p.piedras.avgConf * 100).toFixed(0)}%` : ''),
      });
    } else {
      rows.push({
        id: `${p.name}-piedras`,
        project: p.name,
        module: 'piedras',
        status: 'pendiente',
        resultNum: -1,
        result: 'Sin ejecutar',
        detail: 'La detección de piedras no se ha corrido en este proyecto.',
      });
    }
    // Despoblación
    if (p.despoblacion) {
      rows.push({
        id: `${p.name}-despoblacion`,
        project: p.name,
        module: 'despoblacion',
        status: 'completado',
        resultNum: p.despoblacion.pct,
        result: `${p.despoblacion.pct.toFixed(1)}% despoblada`,
        detail:
          `${p.despoblacion.despoblada_m2.toFixed(0)} m² despoblados ` +
          `de ${(p.despoblacion.analizada_m2 / 10000).toFixed(2)} ha analizadas`,
      });
    } else {
      rows.push({
        id: `${p.name}-despoblacion`,
        project: p.name,
        module: 'despoblacion',
        status: 'pendiente',
        resultNum: -1,
        result: 'Sin ejecutar',
        detail: 'La detección de despoblación no se ha corrido en este proyecto.',
      });
    }
  }
  return rows;
}

export default function ResultsHistoryTable({ projects }) {
  const [search, setSearch] = useState('');
  const [moduleFilter, setModuleFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [sort, setSort] = useState({ key: 'project', dir: 'asc' });
  const [page, setPage] = useState(0);

  const allRows = useMemo(() => buildRows(projects), [projects]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    let rows = allRows.filter((r) => {
      if (moduleFilter && r.module !== moduleFilter) return false;
      if (statusFilter && r.status !== statusFilter) return false;
      if (!q) return true;
      return [r.project, MODULE_META[r.module].label, r.result, r.detail]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });

    rows = [...rows].sort((a, b) => {
      const dir = sort.dir === 'asc' ? 1 : -1;
      if (sort.key === 'result') return (a.resultNum - b.resultNum) * dir;
      return String(a[sort.key]).localeCompare(String(b[sort.key])) * dir;
    });
    return rows;
  }, [allRows, search, moduleFilter, statusFilter, sort]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const rows = filtered.slice(safePage * PAGE_SIZE, safePage * PAGE_SIZE + PAGE_SIZE);

  function toggleSort(key) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === 'asc' ? 'desc' : 'asc' }
        : { key, dir: 'asc' }
    );
    setPage(0);
  }

  function resetFilters() {
    setSearch('');
    setModuleFilter('');
    setStatusFilter('');
    setPage(0);
  }

  const hasFilters = search || moduleFilter || statusFilter;

  return (
    <div className="ivt">
      {/* ── Filtros ── */}
      <div className="ivt-filters">
        <div className="ivt-search">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="11" cy="11" r="8" /><path d="m21 21-4.3-4.3" />
          </svg>
          <input
            type="text"
            placeholder="Buscar por proyecto, módulo o resultado…"
            value={search}
            onChange={(e) => { setSearch(e.target.value); setPage(0); }}
          />
        </div>
        <select
          className="ivt-filter-select"
          value={moduleFilter}
          onChange={(e) => { setModuleFilter(e.target.value); setPage(0); }}
        >
          <option value="">Todos los módulos</option>
          {Object.entries(MODULE_META).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        <select
          className="ivt-filter-select"
          value={statusFilter}
          onChange={(e) => { setStatusFilter(e.target.value); setPage(0); }}
        >
          <option value="">Todos los estados</option>
          {Object.entries(RESULT_STATUS).map(([k, v]) => (
            <option key={k} value={k}>{v.label}</option>
          ))}
        </select>
        {hasFilters && (
          <button type="button" className="ivt-clear" onClick={resetFilters}>
            Limpiar filtros
          </button>
        )}
        <span className="ivt-count">{filtered.length} registro(s)</span>
      </div>

      {/* ── Tabla ── */}
      <div className="ivt-table-wrap">
        <table className="ivt-table">
          <thead>
            <tr>
              {COLUMNS.map((col) => (
                <th
                  key={col.key}
                  className={col.sortable ? 'sortable' : ''}
                  onClick={col.sortable ? () => toggleSort(col.key) : undefined}
                >
                  <span>{col.label}</span>
                  {col.sortable && (
                    <i className={`ivt-sort ${sort.key === col.key ? sort.dir : ''}`}>
                      {sort.key === col.key ? (sort.dir === 'asc' ? '▲' : '▼') : '⇅'}
                    </i>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 && (
              <tr>
                <td colSpan={COLUMNS.length} className="ivt-empty">
                  No hay resultados que coincidan con los filtros.
                </td>
              </tr>
            )}
            {rows.map((r) => {
              const st = RESULT_STATUS[r.status];
              const mod = MODULE_META[r.module];
              return (
                <tr key={r.id}>
                  <td className="ivt-date"><strong>{r.project}</strong></td>
                  <td>
                    <span className="ivt-module">
                      <i style={{ background: mod.color }} />
                      {mod.label}
                    </span>
                  </td>
                  <td className="ivt-result-strong">{r.result}</td>
                  <td className="ivt-result">{r.detail}</td>
                  <td>
                    <span className={`ivt-status ${st.cls}`}>{st.label}</span>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* ── Paginación ── */}
      <div className="ivt-pagination">
        <button type="button" disabled={safePage === 0} onClick={() => setPage(safePage - 1)}>
          ‹ Anterior
        </button>
        <span className="ivt-page-info">Página {safePage + 1} de {pageCount}</span>
        <button
          type="button"
          disabled={safePage >= pageCount - 1}
          onClick={() => setPage(safePage + 1)}
        >
          Siguiente ›
        </button>
      </div>
    </div>
  );
}
