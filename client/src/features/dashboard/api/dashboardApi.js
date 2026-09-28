import { getDetectionResult } from '../../detection/api/detectionApi';
import { listProjects } from '../../projects/api/projectApi';

export async function loadDashboardSnapshot() {
  const projects = await listProjects();
  const detResults = await Promise.all(
    projects.map((project) =>
      getDetectionResult(project.name)
        .then((data) => ({ name: project.name, data }))
        .catch(() => ({ name: project.name, data: { total_detections: 0, detections: [] } }))
    )
  );

  const detStats = {};
  for (const { name, data } of detResults) {
    const dets = data.detections || [];
    const avgConf = dets.length > 0
      ? dets.reduce((sum, detection) => sum + detection.confidence, 0) / dets.length
      : 0;
    detStats[name] = { total: data.total_detections || 0, avgConf };
  }

  return { projects, detStats };
}
