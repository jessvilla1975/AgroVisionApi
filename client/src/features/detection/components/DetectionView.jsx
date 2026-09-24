import ModelDetectionPanel from '../../../components/ModelDetectionPanel';
import ProjectSidebar from '../../projects/components/ProjectSidebar';

export default function DetectionView({
  project,
  onProjectSelect,
  sidebarOpen,
  onToggleSidebar,
  refreshTrigger,
  onImageClick,
  orthophotoBounds
}) {
  return (
    <div className="screen-grid">
      <ProjectSidebar
        open={sidebarOpen}
        onToggle={onToggleSidebar}
        project={project}
        onProjectSelect={onProjectSelect}
      />
      <section className="screen-main">
        {project ? (
          <div className="left-panels">
            <div className="preprocess-section">
              <h3>Detección con modelo entrenado</h3>
              <ModelDetectionPanel
                project={project}
                refreshTrigger={refreshTrigger}
                onImageClick={onImageClick}
                orthophotoBounds={orthophotoBounds}
              />
            </div>
          </div>
        ) : (
          <div className="panel-empty">Selecciona un proyecto para ejecutar detección.</div>
        )}
      </section>
    </div>
  );
}
