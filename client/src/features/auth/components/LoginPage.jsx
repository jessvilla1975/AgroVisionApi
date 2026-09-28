export default function LoginPage({ form, onChange, error, isLoggingIn, onSubmit }) {
  return (
    <div className="login-page">
      <form className="login-card" onSubmit={onSubmit}>
        <span className="login-brand">AgroVision</span>
        <h2>Iniciar sesión</h2>
        <label htmlFor="username">Usuario</label>
        <input
          id="username"
          type="text"
          value={form.username}
          onChange={(event) => onChange((prev) => ({ ...prev, username: event.target.value }))}
          autoComplete="username"
          required
        />
        <label htmlFor="password">Contraseña</label>
        <input
          id="password"
          type="password"
          value={form.password}
          onChange={(event) => onChange((prev) => ({ ...prev, password: event.target.value }))}
          autoComplete="current-password"
          required
        />
        {error && <div className="login-error">{error}</div>}
        <button type="submit" disabled={isLoggingIn}>
          {isLoggingIn ? 'Ingresando...' : 'Entrar'}
        </button>
      </form>
    </div>
  );
}
