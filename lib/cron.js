// Vercel calls the scheduled jobs (vercel.json) with "Authorization: Bearer <CRON_SECRET>". Anything else is
// turned away, so nobody else can set off a round of reminders.
export function cronAllowed(req) {
  const secret = process.env.CRON_SECRET;
  return !!secret && req.headers.get('authorization') === `Bearer ${secret}`;
}
