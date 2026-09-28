import { sendJson } from '../../../shared/http/client';

export function login(username, password) {
  return sendJson('/auth/login', 'POST', { username, password });
}
