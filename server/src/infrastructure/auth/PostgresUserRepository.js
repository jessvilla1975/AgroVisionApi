export class PostgresUserRepository {
  constructor(pool) {
    this.pool = pool;
  }

  async initialize() {
    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS users (
        id SERIAL PRIMARY KEY,
        username VARCHAR(100) UNIQUE NOT NULL,
        password VARCHAR(255) NOT NULL,
        created_at TIMESTAMP WITHOUT TIME ZONE DEFAULT NOW()
      );
    `);
    await this.pool.query(
      `INSERT INTO users (username, password)
       VALUES ($1, $2)
       ON CONFLICT (username) DO UPDATE SET password = EXCLUDED.password`,
      ['admin', 'admin']
    );
  }

  async findByCredentials({ username, password }) {
    const result = await this.pool.query(
      'SELECT id, username FROM users WHERE username = $1 AND password = $2 LIMIT 1',
      [username, password]
    );
    return result.rows[0] || null;
  }
}
