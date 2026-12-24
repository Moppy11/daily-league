import { createHmac } from 'node:crypto';

// Banners ("Score saved.", "Wrong password.") travel in the page address after a form is sent. Each is signed
// with an expiry 10 minutes ahead and only shown while that checks out, so a made-up link
// ("/login?err=We moved, log in at evil.com") shows nothing and a signed one can't be passed around later.
// Banner text that looks like a web address is never shown, whatever its signature, because some banners repeat
// what a player typed (a game or league name).
const KEY = process.env.FLASH_SECRET || process.env.CRON_SECRET || process.env.DATABASE_URL || 'dev';
const mac = (text, exp) => createHmac('sha256', 'flash:' + KEY).update(`${exp}|${text}`).digest('hex').slice(0, 20);

export function signFlash(text) {
  const exp = Math.floor(Date.now() / 60000) + 10;
  return `${exp}.${mac(String(text), exp)}`;
}

const LOOKS_LIKE_LINK = /https?:|www\.|\b[a-z0-9-]+\.(com|net|org|co|io|app|me|xyz|info|ru|uk|us|link|site|online|ly|gg)\b/i;

export function goodFlash(text, sig) {
  if (typeof text !== 'string' || typeof sig !== 'string' || LOOKS_LIKE_LINK.test(text)) return false;
  const [exp, m] = sig.split('.');
  return Number(exp) >= Math.floor(Date.now() / 60000) && m === mac(text, Number(exp));
}
