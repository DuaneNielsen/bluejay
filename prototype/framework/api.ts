export class SiteError extends Error {
  status:number;
  constructor(status:number, message:string) { super(message); this.status = status; }
}
export async function request(path:string, method = "GET", body?:unknown) {
  const response = await fetch("/api/"+path, {
    method, headers:{"X-Bluejay":"site","Content-Type":"application/json"},
    body:body ? JSON.stringify(body) : undefined,
  });
  if (response.ok && method !== "GET" && ["session","register","demo-sso"].includes(path)) {
    try { localStorage.setItem("bluejay:session",crypto.randomUUID()); } catch { /* storage disabled */ }
  }
  if (response.status === 204) return;
  const data = await response.json();
  if (!response.ok) throw new SiteError(response.status,data.error);
  return data;
}
