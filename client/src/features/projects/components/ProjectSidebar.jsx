import ProjectSelector from '../../../components/ProjectSelector';

export default function ProjectSidebar({
  open,
  onToggle,
  project,
  onProjectSelect,
  children
}) {
  return (
    <aside className={`sidebar${open ? '' : ' sidebar-collapsed'}`}>
      <button
        className="sidebar-toggle-btn"
        onClick={onToggle}
        title={open ? 'Ocultar panel' : 'Mostrar panel'}
      >
        {open ? '‹' : '›'}
      </button>
      <div className="sidebar-content">
        <ProjectSelector currentProject={project} onSelect={onProjectSelect} />
        {children}
      </div>
    </aside>
  );
}
