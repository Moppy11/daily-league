import { goodFlash } from '@/lib/flash';

// The green or red banner after a form is sent. Only fresh banners the site signed are shown (see lib/flash.js).
export default function Flash({ sp }) {
  if (sp?.err && goodFlash(sp.err, sp.s)) return <p className="flash err" role="alert">{sp.err}</p>;
  if (sp?.msg && goodFlash(sp.msg, sp.s)) return <p className="flash ok" role="status">{sp.msg}</p>;
  return null;
}
