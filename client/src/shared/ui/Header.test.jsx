import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import Header from './Header';

describe('Header', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.removeAttribute('data-theme');
  });

  it('muestra la conexión y alterna el modo claro', () => {
    localStorage.setItem('agrovision-theme', 'dark');
    render(<Header connected={false} />);
    expect(screen.getByText('Desconectado')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('switch', { name: 'Activar modo claro' }));
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem('agrovision-theme')).toBe('light');
    expect(screen.getByRole('switch', { name: 'Activar modo oscuro' })).toBeInTheDocument();
  });
});
