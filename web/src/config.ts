// The Apps Script /exec URL is not a secret. It comes from web/public/config.json (committed), which the Pages
// workflow may overwrite from the repository variable APPS_SCRIPT_URL.

/** A deployed Apps Script web app URL (personal or Google Workspace account). */
export function isApiUrl(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    /^https:\/\/script\.google\.com\/(?:macros|a\/macros\/[A-Za-z0-9.-]+)\/s\/[A-Za-z0-9_-]{20,}\/exec$/.test(url)
  );
}

/** The API URL, or null when config.json still has the placeholder or can't be read. */
export async function loadApiUrl(base: string = import.meta.env.BASE_URL): Promise<string | null> {
  try {
    const res = await fetch(`${base}config.json`, { cache: 'no-store' });
    if (!res.ok) return null;
    const cfg = (await res.json()) as { apiUrl?: unknown };
    return isApiUrl(cfg.apiUrl) ? cfg.apiUrl : null;
  } catch {
    return null;
  }
}
