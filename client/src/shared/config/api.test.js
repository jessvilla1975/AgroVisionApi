import { describe, expect, it } from 'vitest';
import { API_BASE_URL, apiUrl, websocketUrl } from './api';

describe('direcciones del API', () => {
  it('arma la ruta aunque el camino no empiece con barra', () => {
    expect(apiUrl('/projects')).toBe(`${API_BASE_URL}/projects`);
    expect(apiUrl('health')).toBe(`${API_BASE_URL}/health`);
  });

  it('abre el WebSocket en el puerto del API durante el desarrollo', () => {
    expect(websocketUrl()).toBe('ws://localhost:4000');
  });
});
