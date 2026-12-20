export async function request(path, options = {}) {
  const response = await fetch(path, { signal: AbortSignal.timeout(22000), ...options });
  if (response.status === 204) return;

  const result = await response.json().catch(() => null);
  if (!response.ok || !result) {
    const error = new Error(result?.error?.message ?? 'The server could not complete the request.');
    error.status = response.status;
    throw error;
  }
  return result.data;
}
