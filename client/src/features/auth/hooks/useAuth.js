import { useState } from 'react';
import { login } from '../api/authApi';

export function useAuth() {
  const [user, setUser] = useState(null);
  const [form, setForm] = useState({ username: 'admin', password: 'admin' });
  const [error, setError] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);

  async function handleLogin(event) {
    event.preventDefault();
    setError('');
    setIsLoggingIn(true);
    try {
      const data = await login(form.username, form.password);
      setUser(data.user);
    } catch (err) {
      setError(err.message);
    } finally {
      setIsLoggingIn(false);
    }
  }

  return { user, form, setForm, error, isLoggingIn, handleLogin };
}
