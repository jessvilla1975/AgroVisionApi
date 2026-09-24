import { Router } from 'express';

export function createAuthRouter(authenticateUser) {
  const router = Router();

  router.post('/login', async (req, res) => {
    try {
      const user = await authenticateUser.execute(
        req.body?.username,
        req.body?.password
      );
      if (!user) return res.status(401).json({ error: 'Credenciales inválidas' });
      return res.json({ ok: true, user });
    } catch (error) {
      const status = error.message === 'Usuario y contraseña requeridos' ? 400 : 500;
      return res.status(status).json({
        error: status === 400 ? error.message : 'Error de base de datos'
      });
    }
  });

  return router;
}
