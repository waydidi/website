import { parseLanguagePath, publicLanguagePath } from './language-urls';
import type { SiteLang } from './site-languages';

/** The Worker owns these headers: a client cannot opt a private page into translation. */
export function languageDelivery(request: Request, enabled: boolean, activeLangs?: readonly SiteLang[]) {
  const url = new URL(request.url);
  const parsed = parseLanguagePath(url.pathname);
  const langAllowed = !parsed.prefixed || !activeLangs || activeLangs.includes(parsed.lang);
  const valid = parsed.valid && langAllowed;
  const headers = new Headers(request.headers);
  headers.delete('x-waydidi-language');
  headers.delete('x-waydidi-public-path');
  if (enabled && valid && publicLanguagePath(parsed.path)) {
    headers.set('x-waydidi-language', parsed.lang);
    headers.set('x-waydidi-public-path', parsed.path);
    url.pathname = parsed.path;
  }
  // Constructing a Request from another transfers its body stream. When the flag
  // is off the Worker passes the original to vinext, so do not consume it here.
  return { ...parsed, valid, enabled, request: enabled ? new Request(url, new Request(request, { headers })) : request };
}
