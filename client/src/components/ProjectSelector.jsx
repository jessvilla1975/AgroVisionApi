import { useState, useEffect } from 'react';
import './ProjectSelector.css';

const API = 'http://localhost:4000/api';

export default function ProjectSelector({ currentProject, onSelect }) {
  const [projects, setProjects] = useState([]);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [editingName, setEditingName] = useState(null);
  const [draftName, setDraftName] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [renameError, setRenameError] = useState('');

  function loadProjects() {
    fetch(`${API}/projects`).then(r => r.json()).then(setProjects).catch(() => {});
  }

  useEffect(() => {
    loadProjects();
  }, [currentProject]);

  async function createProject(e) {
    e.preventDefault();
    if (!newName.trim()) return;
    setCreating(true);
    try {
      const r = await fetch(`${API}/projects`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: newName.trim() })
      });
      const data = await r.json();
      setNewName('');
      onSelect(data.project);
    } catch { /* ignore */ }
    setCreating(false);
  }

  function startRename(event, projectName) {
    event.stopPropagation();
    setEditingName(projectName);
    setDraftName(projectName);
    setRenameError('');
  }

  function cancelRename() {
    if (renaming) return;
    setEditingName(null);
    setDraftName('');
    setRenameError('');
  }

  async function saveRename(event) {
    event.preventDefault();
    const nextName = draftName.trim();
    if (!editingName || !nextName) return;
    if (nextName === editingName) {
      cancelRename();
      return;
    }
    setRenaming(true);
    setRenameError('');
    try {
      const response = await fetch(`${API}/projects/${encodeURIComponent(editingName)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: nextName })
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setRenameError(data.error || 'No se pudo renombrar el proyecto');
        setRenaming(false);
        return;
      }
      if (currentProject === editingName) onSelect(data.project);
      setEditingName(null);
      setDraftName('');
      loadProjects();
    } catch {
      setRenameError('No se pudo conectar con el servidor');
    }
    setRenaming(false);
  }

  function openDeleteModal(e, projectName) {
    e.stopPropagation();
    setDeleteTarget(projectName);
    setDeleteConfirm('');
    setDeleteError('');
  }

  function closeDeleteModal() {
    if (deleting) return;
    setDeleteTarget(null);
    setDeleteConfirm('');
    setDeleteError('');
  }

  async function confirmDelete() {
    if (deleteConfirm !== deleteTarget) return;
    setDeleting(true);
    setDeleteError('');
    try {
      const r = await fetch(`${API}/projects/${encodeURIComponent(deleteTarget)}`, {
        method: 'DELETE'
      });
      const data = await r.json();
      if (!r.ok) {
        setDeleteError(data.error || 'Error al eliminar');
        setDeleting(false);
        return;
      }
      if (currentProject === deleteTarget) onSelect('');
      setDeleteTarget(null);
      setDeleteConfirm('');
      loadProjects();
    } catch {
      setDeleteError('No se pudo conectar con el servidor');
    }
    setDeleting(false);
  }

  return (
    <>
      <div className="project-selector">
        <label className="section-label">Proyecto</label>
        <div className="project-list">
          {projects.map(p => (
            editingName === p.name ? (
              <form key={p.name} className="project-rename-form" onSubmit={saveRename}>
                <input
                  type="text"
                  value={draftName}
                  onChange={(event) => { setDraftName(event.target.value); setRenameError(''); }}
                  disabled={renaming}
                  autoFocus
                  aria-label="Nuevo nombre del proyecto"
                  onKeyDown={(event) => { if (event.key === 'Escape') cancelRename(); }}
                />
                <button type="submit" disabled={renaming || !draftName.trim()} title="Guardar nombre">
                  {renaming ? '…' : '✓'}
                </button>
                <button type="button" onClick={cancelRename} disabled={renaming} title="Cancelar">✕</button>
              </form>
            ) : (
            <div
              key={p.name}
              className={`project-item ${p.name === currentProject ? 'active' : ''}`}
              onClick={() => onSelect(p.name)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelect(p.name);
                }
              }}
              role="button"
              tabIndex={0}
            >
              <span className="project-name">{p.name}</span>
              <span className="project-item-right">
                <span className="project-badges">
                  {p.hasOrtho && <span className="badge badge-success">ortomosaico</span>}
                  {p.hasPolygons && <span className="badge badge-info">listo</span>}
                </span>
                <button
                  className="project-edit-btn"
                  title="Editar nombre"
                  onClick={(event) => startRename(event, p.name)}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round">
                    <path d="M12 20h9"/>
                    <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z"/>
                  </svg>
                </button>
                <button
                  className="project-delete-btn"
                  title="Eliminar proyecto"
                  onClick={e => openDeleteModal(e, p.name)}
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none"
                    stroke="currentColor" strokeWidth="2"
                    strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="3 6 5 6 21 6"/>
                    <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6"/>
                    <path d="M10 11v6M14 11v6"/>
                    <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2"/>
                  </svg>
                </button>
              </span>
            </div>
            )
          ))}
          {renameError && <div className="project-rename-error">{renameError}</div>}
        </div>
        <form className="new-project-form" onSubmit={createProject}>
          <input
            type="text"
            placeholder="Nuevo proyecto..."
            value={newName}
            onChange={e => setNewName(e.target.value)}
            disabled={creating}
          />
          <button type="submit" disabled={creating || !newName.trim()}>+</button>
        </form>
      </div>

      {deleteTarget && (
        <div className="delete-modal">
            <button className="delete-modal-close" onClick={closeDeleteModal} disabled={deleting} title="Cerrar">✕</button>
            <div className="delete-modal-icon">🗑️</div>
            <h3 className="delete-modal-title">Eliminar proyecto</h3>
            <p className="delete-modal-desc">
              Esta acción es <strong>irreversible</strong>. Se eliminarán todas las
              imágenes, el ortomosaico, los polígonos, las detecciones y todos los
              archivos del proyecto.
            </p>
            <div className="delete-modal-confirm-label">
              Escribe <strong>{deleteTarget}</strong> para confirmar:
            </div>
            <input
              className={`delete-modal-input ${deleteConfirm && deleteConfirm !== deleteTarget ? 'error' : ''}`}
              type="text"
              placeholder={deleteTarget}
              value={deleteConfirm}
              onChange={e => { setDeleteConfirm(e.target.value); setDeleteError(''); }}
              disabled={deleting}
              autoFocus
              onKeyDown={e => {
                if (e.key === 'Enter' && deleteConfirm === deleteTarget) confirmDelete();
                if (e.key === 'Escape') closeDeleteModal();
              }}
            />
            {deleteError && <div className="delete-modal-error">{deleteError}</div>}
            <div className="delete-modal-actions">
              <button
                className="delete-modal-cancel"
                onClick={closeDeleteModal}
                disabled={deleting}
              >
                Cancelar
              </button>
              <button
                className="delete-modal-confirm"
                onClick={confirmDelete}
                disabled={deleteConfirm !== deleteTarget || deleting}
              >
                {deleting ? 'Eliminando…' : 'Eliminar proyecto'}
              </button>
            </div>
          </div>
      )}
    </>
  );
}
