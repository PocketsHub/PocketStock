// Thin wrappers over app.pb.send for the /api/stock/* routes.

export function post(path, body) {
  return app.pb.send(path, { method: "POST", body });
}

// files: { fieldName: File | File[] }; payload is sent as the "@jsonPayload" field.
export function postMultipart(path, payload, files = {}) {
  const fd = new FormData();
  fd.append("@jsonPayload", JSON.stringify(payload));
  for (const [name, value] of Object.entries(files)) {
    for (const f of Array.isArray(value) ? value : [value]) {
      if (f) fd.append(name, f);
    }
  }
  return app.pb.send(path, { method: "POST", body: fd });
}
