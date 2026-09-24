import path from 'path';

export function createModelDefinitions(projectRoot) {
  return {
    stones: {
      label: 'Piedras',
      color: '#e6194b',
      tasks: {
        detection: {
          runsDirectory: path.join(projectRoot, 'models', 'stones', 'runs'),
          directModels: {
            best: path.join(projectRoot, 'models', 'stones', 'best.pt')
          }
        }
      }
    },
    weeds: {
      label: 'Malezas',
      color: '#2563eb',
      tasks: {
        detection: path.join(projectRoot, 'models', 'weeds', 'runs'),
        segmentation: path.join(projectRoot, 'models', 'weeds', 'segmentation', 'runs')
      }
    },
    stress: {
      label: 'Estrés',
      color: '#f59e0b',
      tasks: {
        detection: path.join(projectRoot, 'models', 'stress', 'runs'),
        segmentation: path.join(projectRoot, 'models', 'stress', 'segmentation', 'runs')
      }
    }
  };
}
