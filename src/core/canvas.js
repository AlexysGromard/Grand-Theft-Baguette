// Canvas 2D du HUD : contexte, taille écran (W, H, DPR) et redirection temporaire du contexte.

const cv = document.getElementById('game');
let ctx = cv.getContext('2d');

let W = 0,
  H = 0,
  DPR = 1;
function resize() {
  DPR = Math.min(2, window.devicePixelRatio || 1);
  W = innerWidth;
  H = innerHeight;
  cv.width = Math.round(W * DPR);
  cv.height = Math.round(H * DPR);
  cv.style.width = W + 'px';
  cv.style.height = H + 'px';
}
addEventListener('resize', resize);
resize();

function withCtx(g, fn) {
  const o = ctx;
  ctx = g;
  try {
    fn();
  } finally {
    ctx = o;
  }
}

export { DPR, H, W, ctx, cv, withCtx };
