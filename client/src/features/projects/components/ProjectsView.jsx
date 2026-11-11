import OrthophotoPlane from '../../../shared/ui/OrthophotoPlane';
import OrthophotoUpload from './OrthophotoUpload';
import ProjectSidebar from './ProjectSidebar';

export default function ProjectsView({
  project,
  onProjectSelect,
  sidebarOpen,
  onToggleSidebar,
  onUpload,
  uploadProgress,
  uploadStatus,
  placingOrthophoto,
  onOrthophotoPlaced,
  orthophotoBounds,
  orthophotoPreviewUrl,
  overlayError
}) {
  return (
    <div className="screen-grid">
      <ProjectSidebar
        open={sidebarOpen}
        onToggle={onToggleSidebar}
        project={project}
        onProjectSelect={onProjectSelect}
      >
        {project && (
          <OrthophotoUpload
            onUpload={onUpload}
            progress={uploadProgress !== null && uploadProgress < 100 ? uploadProgress : null}
            status={placingOrthophoto ? '' : uploadStatus}
            disabled={uploadProgress !== null || placingOrthophoto}
          />
        )}
      </ProjectSidebar>
      <section className="screen-main">
        {project ? (
          <div className="projects-layout">
            <div className="map-section">
              <h3>Ortomosaico sobre Mapbox</h3>
              <div className="map-section-stage">
                <OrthophotoPlane
                  imageUrl={orthophotoBounds ? orthophotoPreviewUrl : null}
                  bounds={orthophotoBounds}
                  revealFromWorld
                  placing={placingOrthophoto}
                  onPlaced={onOrthophotoPlaced}
                />
                {!orthophotoBounds && !placingOrthophoto && (
                  <p className="map-section-hint">
                    {uploadProgress !== null
                      ? 'Subiendo el GeoTIFF. Al georreferenciarlo, el mapa se acercará al lote.'
                      : overlayError || 'Vista mundial. Sube un GeoTIFF georreferenciado para volar hasta el lote.'}
                  </p>
                )}
              </div>
            </div>
            <div className="preview-section">
              <h3>Insumo de análisis</h3>
              <div className="panel-empty">
                El GeoTIFF se almacena dentro de <strong>datasets/{project}</strong>.
                Al cargarlo, el sistema prepara automáticamente las teselas para los modelos.
              </div>
            </div>
          </div>
        ) : (
          <div className="panel-empty">Selecciona o crea un proyecto para continuar.</div>
        )}
      </section>
    </div>
  );
}
