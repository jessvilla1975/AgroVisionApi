import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import LoginPage from './LoginPage';

describe('LoginPage', () => {
  it('envía el formulario y muestra el error de ingreso', () => {
    const onSubmit = vi.fn((event) => event.preventDefault());
    const onChange = vi.fn();
    render(
      <LoginPage
        form={{ username: 'admin', password: 'admin' }}
        onChange={onChange}
        error="Credenciales inválidas"
        isLoggingIn={false}
        onSubmit={onSubmit}
      />
    );

    fireEvent.change(screen.getByLabelText('Usuario'), { target: { value: 'campo' } });
    expect(onChange).toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));
    expect(onSubmit).toHaveBeenCalled();
    expect(screen.getByText('Credenciales inválidas')).toBeInTheDocument();
  });

  it('bloquea el botón mientras entra', () => {
    render(
      <LoginPage
        form={{ username: '', password: '' }}
        onChange={() => {}}
        error=""
        isLoggingIn
        onSubmit={() => {}}
      />
    );
    expect(screen.getByRole('button', { name: 'Ingresando...' })).toBeDisabled();
  });
});
