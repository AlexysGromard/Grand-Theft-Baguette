// Recherche d'un lieu sur la grande carte : un champ au-dessus du plan, les résultats les plus proches d'abord.
// Entrée ou un clic sur un résultat lance le GPS. Le champ garde ses touches (input.js ne les voit pas).
import { pp } from '../core/state.js';
import { distText, setWaypoint } from '../game/gps.js';
import { toast } from '../game/objectives.js';
import { allPois } from './minimap.js';
import { searchPlaces } from './placeSearch.js';

const box = document.createElement('div'),
  input = document.createElement('input'),
  list = document.createElement('div');
box.id = 'mapsearch';
box.className = 'hidden';
input.type = 'text';
input.placeholder = '🔎 Chercher un lieu';
input.maxLength = 40;
input.autocomplete = 'off';
input.spellcheck = false;
list.className = 'ms-list';
box.append(input, list);
document.body.append(box);

let results = [],
  sel = 0;

function span(cls, text) {
  const e = document.createElement('span');
  e.className = cls;
  e.textContent = text;
  return e;
}

function show() {
  list.replaceChildren(
    ...results.map(({ p, d }, i) => {
      const row = document.createElement('div'),
        ic = span('ms-icon', p.icon);
      row.className = 'ms-row' + (i === sel ? ' sel' : '');
      ic.style.background = p.bg;
      row.append(ic, span('ms-name', p.label), span('ms-dist', distText(d)));
      // mousedown plutôt que click : le champ perdrait la main avant, et la liste avec
      row.addEventListener('mousedown', (e) => {
        e.preventDefault();
        go(p);
      });
      return row;
    }),
  );
  if (input.value.trim() && !results.length) list.append(span('ms-none', 'Aucun lieu à ce nom'));
}

function refresh() {
  const P = pp();
  results = searchPlaces(
    allPois().filter((p) => !p.waypoint),
    input.value,
    P.x,
    P.y,
  );
  sel = 0;
  show();
}

function go(p) {
  setWaypoint(p.x, p.y, p.label);
  toast(`📍 GPS vers ${p.label}`);
  clear();
  input.blur();
}

function clear() {
  input.value = '';
  results = [];
  show();
}

input.addEventListener('input', refresh);
input.addEventListener('keydown', (e) => {
  if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
    e.preventDefault();
    if (!results.length) return;
    sel = (sel + (e.code === 'ArrowDown' ? 1 : results.length - 1)) % results.length;
    show();
  } else if (e.code === 'Enter') {
    if (results[sel]) go(results[sel].p);
  } else if (e.code === 'Escape') {
    // un premier Échap quitte le champ ; le suivant ferme la carte, comme d'habitude
    clear();
    input.blur();
  }
});

/** Place le champ au-dessus du plan (en pixels CSS), ou le cache quand `at` est null. */
function syncSearch(at) {
  box.classList.toggle('hidden', !at);
  if (!at) {
    if (document.activeElement === input) input.blur();
    if (input.value) clear();
    return;
  }
  const left = `${Math.round(at.x)}px`,
    top = `${Math.round(at.y)}px`,
    width = `${Math.round(at.w)}px`;
  if (box.style.left !== left) box.style.left = left;
  if (box.style.top !== top) box.style.top = top;
  if (box.style.width !== width) box.style.width = width;
}

/** Résultats en cours, mis en évidence sur le plan. */
const searchResults = () => results;

export { searchResults, syncSearch };
