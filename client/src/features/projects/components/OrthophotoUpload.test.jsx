import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import OrthophotoUpload from './OrthophotoUpload';

describe('OrthophotoUpload', () => {
  it('acepta un único archivo GeoTIFF', () => {
    const onUpload = vi.fn();
    const { container } = render(
      <OrthophotoUpload onUpload={onUpload} progress={null} />
    );
    const input = container.querySelector('input[type="file"]');
    const file = new File(['tiff'], 'lote.tif', { type: 'image/tiff' });

    fireEvent.change(input, { target: { files: [file] } });

    expect(onUpload).toHaveBeenCalledWith(file);
  });

  it('ignora archivos que no son TIFF y muestra el progreso', () => {
    const onUpload = vi.fn();
    const { container } = render(
      <OrthophotoUpload onUpload={onUpload} progress={45} status="Subiendo" />
    );
    const input = container.querySelector('input[type="file"]');
    fireEvent.change(input, {
      target: { files: [new File(['jpg'], 'foto.jpg', { type: 'image/jpeg' })] }
    });

    expect(onUpload).not.toHaveBeenCalled();
    expect(screen.getByText('45%')).toBeInTheDocument();
    expect(screen.getByText('Subiendo')).toBeInTheDocument();
  });
});
