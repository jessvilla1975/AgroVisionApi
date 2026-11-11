import { useState } from 'react';
import { login } from '../api/authApi';

const USER_KEY = 'agrovision.user';

function readStoredUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const user = JSON.parse(raw);
    if (!user || typeof user.username !== 'string' || !user.username) return null;
    return user;
  } catch {
    return null;
  }
}

export function useAuth() {
  const [user, setUser] = useState(readStoredUser);
  const [form, setForm] = useState({ username: 'admin', password: 'admin' });
  const [error, setError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setIsLoggingIn(true);
    try {
      const data = await login(form.username, form.password);
      localStorage.setItem(USER_KEY, JSON.stringify(data.user));
      setUser(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoggingIn(false);
    }
  }

  function handleLogout() {
    localStorage.removeItem(USER_KEY);
    setUser(null);
    setError('');
  }

  return { user, form, setForm, error, isLoggingIn, handleLogin, handleLogout };
}
