import Header from '../shared/ui/Header';

const VIEWS = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'proyectos', label: 'Proyectos' },
  { id: 'preprocesamiento', label: 'Preprocesamiento' },
  { id: 'deteccion_modelo', label: 'Detección' },
  { id: 'entrenar_modelo', label: 'Entrenar modelo' },
  { id: 'resultados_modelos', label: 'Resultados de modelos' },
  { id: 'evolucion_modelos', label: 'Evolución de modelos' }
];

export default function AppShell({ connected, username, activeView, onNavigate, onLogout, children }) {
  return (
    <div className="app">
      <Header connected={connected} />
      <div className="app-content">
        <aside className="nav-sidebar">
          <div className="nav-sidebar-header">
            <h3>Menú</h3>
            <p>{username}</p>
          </div>
          <nav className="nav-menu">
            {VIEWS.map((view) => (
              <button
                key={view.id}
                type="button"
                className={`nav-item ${activeView === view.id ? 'active' : ''}`}
                onClick={() => onNavigate(view.id)}
              >
                {view.label}
              </button>
            ))}
          </nav>
          <button type="button" className="nav-logout" onClick={onLogout}>
            Cerrar sesión
          </button>
        </aside>
        <main className="main-area">{children}</main>
      </div>
    </div>
  );
}
