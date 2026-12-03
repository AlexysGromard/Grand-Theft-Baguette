// Ticket à gratter du tabac (pur : testable). Comme un vrai ticket, on gagne parfois mais on perd sur la durée :
// environ un ticket sur trois gagne, et un ticket rend en moyenne environ 3,30 EUR pour 5 EUR misés.
const SCRATCH_PRICE = 5;

/** Lots possibles et leur probabilité. Le reste (environ 67 %) est perdant. */
const PRIZES = [
  { win: 5, p: 0.2217 },
  { win: 10, p: 0.08 },
  { win: 20, p: 0.025 },
  { win: 100, p: 0.003 },
  { win: 1000, p: 0.0003 },
  { win: 15000, p: 0.00002 }, // jackpot : une chance sur 50 000
];

/** Tire un ticket. `r` est un nombre dans [0, 1[ (Math.random par défaut). Renvoie le gain, 0 si perdu. */
function drawScratch(r = Math.random()) {
  let acc = 0;
  for (const { win, p } of PRIZES) {
    acc += p;
    if (r < acc) return win;
  }
  return 0;
}

export { PRIZES, SCRATCH_PRICE, drawScratch };
