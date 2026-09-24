export class Credentials {
  constructor(username, password) {
    this.username = String(username || '').trim();
    this.password = String(password || '');
    if (!this.username || !this.password) {
      throw new Error('Usuario y contraseña requeridos');
    }
  }
}
