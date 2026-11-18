import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { login } from '../api/authApi';
import { useAuth } from './useAuth';

vi.mock('../api/authApi', () => ({ login: vi.fn() }));

describe('useAuth', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.mocked(login).mockReset();
  });

  it('recupera la sesión guardada y descarta un valor ilegible', () => {
    localStorage.setItem('agrovision.user', JSON.stringify({ username: 'admin' }));
    const stored = renderHook(() => useAuth());
    expect(stored.result.current.user).toEqual({ username: 'admin' });

    localStorage.setItem('agrovision.user', '{');
    const broken = renderHook(() => useAuth());
    expect(broken.result.current.user).toBeNull();
  });

  it('guarda el usuario al entrar y lo borra al salir', async () => {
    login.mockResolvedValue({ user: { id: 1, username: 'admin' } });
    const { result } = renderHook(() => useAuth());

    await act(async () => {
      await result.current.handleLogin({ preventDefault() {} });
    });
    expect(result.current.user.username).toBe('admin');
    expect(JSON.parse(localStorage.getItem('agrovision.user')).username).toBe('admin');

    act(() => result.current.handleLogout());
    expect(result.current.user).toBeNull();
    expect(localStorage.getItem('agrovision.user')).toBeNull();
  });

  it('muestra el error del servidor sin cambiar de sesión', async () => {
    login.mockRejectedValue(new Error('Credenciales inválidas'));
    const { result } = renderHook(() => useAuth());
    await act(async () => {
      await result.current.handleLogin({ preventDefault() {} });
    });
    expect(result.current.user).toBeNull();
    expect(result.current.error).toBe('Credenciales inválidas');
    expect(result.current.isLoggingIn).toBe(false);
  });
});
