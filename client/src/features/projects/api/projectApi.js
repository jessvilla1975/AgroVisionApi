import { apiUrl } from '../../../shared/config/api';

export function uploadOrthophoto(project, file, onProgress) {
  const formData = new FormData();
  formData.append('orthophoto', file);

  return new Promise((resolve, reject) => {
    const request = new XMLHttpRequest();
    request.open(
      'POST',
      apiUrl(`/projects/${encodeURIComponent(project)}/orthophoto`)
    );
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        onProgress?.(Math.round((event.loaded / event.total) * 100));
      }
    };
    request.onload = () => {
      let data = {};
      try { data = JSON.parse(request.responseText); } catch { /* response may be empty */ }
      if (request.status >= 200 && request.status < 300) resolve(data);
      else reject(new Error(data.error || 'No se pudo procesar el ortomosaico'));
    };
    request.onerror = () => reject(new Error('No se pudo conectar con el servidor'));
    request.send(formData);
  });
}
