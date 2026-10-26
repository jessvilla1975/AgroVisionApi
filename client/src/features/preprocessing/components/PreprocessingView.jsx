import PolygonsPanel from './PolygonsPanel';
import PreprocessPanel from './PreprocessPanel';
import { preprocessedDownloadUrl, preprocessedImageUrl } from '../api/preprocessApi';
import ProjectSidebar from '../../projects/components/ProjectSidebar';

function ProcessedTiles({ project, tiles, cacheKey, onImageClick }) {
  if (!tiles.length) {
    return (
      <div className="panel-empty preprocess-col-empty">
        Las imágenes preprocesadas aparecerán aquí después de ejecutar el proceso.
      </div>
    );
  }

  return (
    <>
      <div className="preprocess-summary">
        <span className="pp-count">{tiles.length}</span>
        <span className="pp-label">imágenes</span>
        <span className="pp-sep">&middot;</span>
        <span className="pp-total" style={{ marginLeft: 'auto' }}>
          {tiles.reduce((sum, tile) => sum + parseFloat(tile.sizeMB), 0).toFixed(1)} MB
        </span>
      </div>
      <div className="preprocess-grid">
        {tiles.map((tile) => {
          const source = preprocessedImageUrl(project, tile.name, cacheKey);
          return (
            <div key={`${tile.name}-${cacheKey}`} className="pp-card" title={tile.name}>
              <button className="pp-thumb" onClick={() => onImageClick(source, tile.name)}>
                <img src={source} alt={tile.name} />
                <span className="pp-hover-overlay">
                  <span className="pp-hover-name">{tile.name}</span>
                </span>
              </button>
              <div className="pp-info">
                <span className="pp-size">{tile.sizeMB} MB</span>
                <a href={preprocessedDownloadUrl(project, tile.name)} className="pp-dl" download title="Descargar">
                  ↓
                </a>
              </div>
            </div>
          );
        })}
      </div>
    </>
  );
}

export default function PreprocessingView({
  project,
  onProjectSelect,
  sidebarOpen,
  onToggleSidebar,
  onImageClick,
  polygonsRefresh,
  preprocessRefresh,
  preprocessProgress,
  preprocessStatus,
  preprocessMessage,
  preprocessTiles,
  preprocessCacheKey,
  onTilesUpdate,
  onResetPreprocess,
}) {
  return (
    <div className="screen-grid">
      <ProjectSidebar
        open={sidebarOpen}
        onToggle={onToggleSidebar}
        project={project}
        onProjectSelect={onProjectSelect}
      />
      <section className="screen-main" style={{ paddingLeft: 16 }}>
        {project ? (
          <div className="preprocess-three-col">
            <div className="preprocess-col">
              <div className="preprocess-col-header">
                <span className="preprocess-col-badge preprocess-col-badge--poly">Original</span>
                <h3>Polígonos</h3>
              </div>
              <PolygonsPanel
                project={project}
                onImageClick={onImageClick}
                refreshTrigger={polygonsRefresh}
              />
            </div>

            <div className="preprocess-col preprocess-col--controls">
              <div className="preprocess-col-header">
                <span className="preprocess-col-badge preprocess-col-badge--settings">Ajustes</span>
                <h3>Preprocesamiento</h3>
              </div>
              <PreprocessPanel
                project={project}
                onImageClick={onImageClick}
                refreshTrigger={preprocessRefresh}
                preprocessProgress={preprocessProgress}
                preprocessStatus={preprocessStatus}
                preprocessMessage={preprocessMessage}
                preprocessCacheKey={preprocessCacheKey}
                hideGrid
                onTilesUpdate={onTilesUpdate}
                onResetPreprocess={onResetPreprocess}
              />
            </div>

            <div className="preprocess-col">
              <div className="preprocess-col-header">
                <span className="preprocess-col-badge preprocess-col-badge--result">Resultado</span>
                <h3>Preprocesadas</h3>
              </div>
              <ProcessedTiles
                project={project}
                tiles={preprocessTiles}
                cacheKey={preprocessCacheKey}
                onImageClick={onImageClick}
              />
            </div>
          </div>
        ) : (
          <div className="panel-empty">Selecciona un proyecto para continuar.</div>
        )}
      </section>
    </div>
  );
}
