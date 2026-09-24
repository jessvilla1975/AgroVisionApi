import OrthophotoPlane from '../../../components/OrthophotoPlane';
import OrthophotoUpload from '../../../components/OrthophotoUpload';
import ProjectSidebar from './ProjectSidebar';

export default function ProjectsView({
  project,
  onProjectSelect,
  sidebarOpen,
  onToggleSidebar,
  onUpload,
  uploadProgress,
  uploadStatus,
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
            progress={uploadProgress}
            status={uploadStatus}
            disabled={uploadProgress !== null}
          />
        )}
      </ProjectSidebar>
      <section className="screen-main">
        {project ? (
          <div className="projects-layout">
            <div className="map-section">
              <h3>Ortomosaico sobre Mapbox</h3>
              {orthophotoBounds ? (
                <OrthophotoPlane
                  imageUrl={orthophotoPreviewUrl}
                  bounds={orthophotoBounds}
                />
              ) : (
                <div className="panel-empty">
                  Sube un ortomosaico GeoTIFF georreferenciado para visualizarlo.
                  {overlayError ? ` ${overlayError}` : ''}
                </div>
              )}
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
