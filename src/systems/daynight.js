// Horloge du jeu : une heure de jeu par minute réelle (24 min pour une journée). Module pur.
const HOURS_PER_FRAME = 1 / 3600;
const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Lumière à l'heure h (0-24). day : 0 la nuit, 1 en plein jour ; dusk : 1 quand le soleil frôle l'horizon ;
 * dir : direction vers l'astre qui éclaire (soleil le jour, lune la nuit), jamais trop bas pour garder des
 * ombres lisibles.
 */
function daylight(h) {
  const a = ((h - 6) / 12) * Math.PI, // lever à 6 h, coucher à 18 h
    elev = Math.sin(a),
    day = smooth(-0.12, 0.22, elev),
    dusk = Math.max(0, 1 - Math.abs(elev + 0.03) / 0.3),
    b = elev >= 0 ? a : a + Math.PI,
    x = Math.cos(b) * 0.8,
    y = Math.max(0.45, Math.abs(Math.sin(b))),
    z = 0.3,
    n = Math.hypot(x, y, z);
  return { day, dusk, dir: [x / n, y / n, z / n] };
}

const DAYS = ['Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.', 'Dim.'];
/** Jour de la semaine (0 = lundi) du jour n de la partie. */
const weekday = (n) => ((n % 7) + 7) % 7;
/** Bouchons du dimanche soir : tout le monde rentre de week-end en même temps. */
const sundayJam = (day, h) => weekday(day) === 6 && h >= 17 && h < 21;

/** « Mer. 21:34 » */
const dateText = (day, h) => `${DAYS[weekday(day)]} ${clockText(h)}`;

/** « 21:34 » */
function clockText(h) {
  const m = Math.floor((((h % 24) + 24) % 24) * 60);
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
}

export { DAYS, HOURS_PER_FRAME, clockText, dateText, daylight, sundayJam, weekday };
