// Fond de la minimap, précalculé une fois.
import { blocks } from '../world/city.js';
import { WORLD } from '../world/layout.js';

/* minimap */
const MM = document.createElement('canvas');
MM.width = MM.height = 200;
{
  const m = MM.getContext('2d'),
    s = 200 / WORLD;
  m.fillStyle = '#4b4e55';
  m.fillRect(0, 0, 200, 200);
  const col = {
    haus: '#b8ac93',
    parc: '#5f9e48',
    place: '#d8d0c0',
    cite: '#9a968c',
    hopital: '#eceff1',
    police: '#5a6f96',
    garage: '#b04848',
  };
  for (const row of blocks)
    for (const b of row) {
      m.fillStyle = col[b.type];
      m.fillRect(b.x0 * s, b.y0 * s, (b.x1 - b.x0) * s, (b.y1 - b.y0) * s);
    }
}

export { MM };
