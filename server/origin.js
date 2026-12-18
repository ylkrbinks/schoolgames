// Adresse publique du site, d'après la requête (Render passe par un proxy HTTPS).
// L'hôte est filtré : rien d'autre que des lettres, chiffres, points, tirets et un port.
export function originOf(req) {
  const first = (v) => String(v || '').split(',')[0].trim();
  const host = first(req.headers['x-forwarded-host']) || first(req.headers.host);
  const proto = first(req.headers['x-forwarded-proto']) === 'https' ? 'https' : 'http';
  if (!/^[a-z0-9.-]{1,253}(:\d{1,5})?$/i.test(host)) return '';
  return proto + '://' + host.toLowerCase();
}
