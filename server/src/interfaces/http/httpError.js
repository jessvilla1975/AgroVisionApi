export function sendDomainError(res, error) {
  const status = error.status || (error.valid ? 400 : 500);
  const payload = { error: error.message };
  if (error.valid) payload.valid = error.valid;
  return res.status(status).json(payload);
}
