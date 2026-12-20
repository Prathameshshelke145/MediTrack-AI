export function sendError(res, status, code, message) {
  return res.status(status).json({ success: false, error: { code, message } });
}
