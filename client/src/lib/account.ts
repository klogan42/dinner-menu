/** Both helpers resolve to false when the server did not make the change. */
async function succeeded(request: Promise<Response>) {
  try {
    const res = await request;
    return res.ok;
  } catch {
    return false;
  }
}

export function saveAccountName(name: string) {
  return succeeded(
    fetch("/api/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: name.trim() }),
    })
  );
}

export function deleteAccount() {
  return succeeded(fetch("/api/account", { method: "DELETE" }));
}
