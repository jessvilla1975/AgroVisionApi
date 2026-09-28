import path from 'path';
import { fileURLToPath } from 'url';
import { createApp } from './src/bootstrap/createApp.js';
import { createContainer } from './src/bootstrap/createContainer.js';
import { loadConfig } from './src/config/loadConfig.js';

const serverDir = path.dirname(fileURLToPath(import.meta.url));
const config = loadConfig({
  serverDir,
  projectRoot: path.resolve(serverDir, '..')
});
const container = createContainer(config);
const { listen } = createApp(container);

container.userRepository.initialize()
  .then(() => listen())
  .catch((err) => {
    console.error('No se pudo inicializar PostgreSQL:', err.message);
    process.exit(1);
  });
