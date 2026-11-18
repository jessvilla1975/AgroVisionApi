import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import AppShell from './AppShell';

describe('AppShell', () => {
  it('cambia de pantalla y cierra la sesión', () => {
    const onNavigate = vi.fn();
    const onLogout = vi.fn();
    render(
      <AppShell connected username="admin" activeView="dashboard" onNavigate={onNavigate} onLogout={onLogout}>
        <p>Panel</p>
      </AppShell>
    );

    expect(screen.getByText('admin')).toBeInTheDocument();
    expect(screen.getByText('Panel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Detección' }));
    fireEvent.click(screen.getByRole('button', { name: 'Evolución de modelos' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar sesión' }));
    expect(onNavigate).toHaveBeenNthCalledWith(1, 'deteccion_modelo');
    expect(onNavigate).toHaveBeenNthCalledWith(2, 'evolucion_modelos');
    expect(onLogout).toHaveBeenCalledOnce();
  });
});
