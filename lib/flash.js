import { createHmac } from 'node:crypto';

// Banners ("Score saved.", "Wrong password.") travel in the page address after a form is sent. Each one is signed
// here, and a banner is only shown when its signature matches, so a link someone makes up
// ("/login?err=We moved, log in at evil.com") shows nothing.
const KEY = process.env.FLASH_SECRET || process.env.CRON_SECRET || process.env.DATABASE_URL || 'dev';
export const signFlash = (text) => createHmac('sha256', 'flash:' + KEY).update(String(text)).digest('hex').slice(0, 20);
export const goodFlash = (text, sig) => typeof text === 'string' && typeof sig === 'string' && sig === signFlash(text);
