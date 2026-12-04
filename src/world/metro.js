// Plan du métro : quatre lignes entre les bouches de métro de props.js. Module pur.
const LINES = [
  {
    id: '1',
    c: '#ffcd00',
    stops: ['Montparnasse', 'Opéra', 'Châtelet', 'République', 'Nation', 'Château de Vincennes'],
  },
  {
    id: '2',
    c: '#2a5bd7',
    stops: ['Pigalle', 'Abbesses', 'Saint-Lazare', 'Nation', "Place d'Italie", 'Denfert-Rochereau'],
  },
  {
    id: '4',
    c: '#be418d',
    stops: ['Basilique de Saint-Denis', 'Bastille', 'République', 'Gare du Nord', 'Bir-Hakeim'],
  },
  {
    id: '9',
    c: '#b6bd00',
    stops: ['Boulogne-Pont de Saint-Cloud', 'Montparnasse', 'Bercy', 'Gare du Nord', "Place d'Italie"],
  },
];

/**
 * Trajet le plus court : un arrêt coûte 1, une correspondance 0,6 (à arrêts égaux, on reste assis).
 * Renvoie { stops, legs: [{ line, to }] } (une étape par ligne prise), ou null.
 */
function metroRoute(from, to) {
  const key = (s, l) => s + '|' + l,
    best = new Map(),
    prev = new Map(),
    open = [];
  for (const l of LINES)
    if (l.stops.includes(from)) {
      best.set(key(from, l.id), 0);
      open.push({ s: from, l: l.id, c: 0 });
    }
  while (open.length) {
    open.sort((a, b) => a.c - b.c);
    const cur = open.shift(),
      k = key(cur.s, cur.l);
    if (cur.c > best.get(k)) continue;
    if (cur.s === to) {
      const states = [];
      for (let q = k; q; q = prev.get(q)) states.unshift(q.split('|'));
      const legs = [];
      let stops = 0;
      for (let i = 1; i < states.length; i++) {
        const [s, line] = states[i];
        if (s === states[i - 1][0]) continue; // correspondance
        stops++;
        if (legs.length && legs.at(-1).line === line) legs.at(-1).to = s;
        else legs.push({ line, to: s });
      }
      return { stops, legs };
    }
    const line = LINES.find((l) => l.id === cur.l),
      i = line.stops.indexOf(cur.s),
      moves = [line.stops[i - 1], line.stops[i + 1]]
        .filter(Boolean)
        .map((s) => ({ s, l: cur.l, c: cur.c + 1 }));
    for (const l of LINES)
      if (l.id !== cur.l && l.stops.includes(cur.s)) moves.push({ s: cur.s, l: l.id, c: cur.c + 0.6 });
    for (const m of moves) {
      const mk = key(m.s, m.l);
      if (m.c < (best.get(mk) ?? Infinity)) {
        best.set(mk, m.c);
        prev.set(mk, k);
        open.push(m);
      }
    }
  }
  return null;
}

export { LINES, metroRoute };
