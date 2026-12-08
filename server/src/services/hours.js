// Opening hours. Example: { mon: { open: '12:00', close: '23:30', closed: false }, ... }
// A close time after midnight (e.g. open 18:00, close 02:00) is supported.
const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + (m || 0); };

export function openState(settings, now = new Date()) {
  if (settings.onlinePaused) return { open: false, reason: 'paused' };
  const hours = settings.openingHours;
  if (!hours) return { open: true };
  const mins = now.getHours() * 60 + now.getMinutes();
  const today = hours[DAYS[now.getDay()]];
  const yesterday = hours[DAYS[(now.getDay() + 6) % 7]];
  // Still inside yesterday's late-night shift?
  if (yesterday && !yesterday.closed && toMin(yesterday.close) < toMin(yesterday.open) && mins < toMin(yesterday.close)) return { open: true };
  if (today && !today.closed) {
    const o = toMin(today.open);
    const c = toMin(today.close);
    if (c > o ? mins >= o && mins < c : mins >= o) return { open: true };
    if (mins < o) return { open: false, reason: 'closed', opensAt: today.open };
  }
  for (let i = 1; i <= 7; i++) {
    const d = hours[DAYS[(now.getDay() + i) % 7]];
    if (d && !d.closed) return { open: false, reason: 'closed', opensAt: d.open, opensDay: DAYS[(now.getDay() + i) % 7] };
  }
  return { open: false, reason: 'closed' };
}
