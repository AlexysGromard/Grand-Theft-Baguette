// Physique d'une voiture (pure : pas de DOM, testable).
import { clamp } from '../core/utils.js';
import { blockAt } from '../world/city.js';

function carPhysics(c, thr, steer, hb, dt) {
  const f0 = c.vx * Math.cos(c.a) + c.vy * Math.sin(c.a);
  c.a += steer * c.m.turn * clamp(f0 / 2.5, -1, 1) * dt * (hb ? 1.5 : 1);
  const fx = Math.cos(c.a),
    fy = Math.sin(c.a);
  let fwd = c.vx * fx + c.vy * fy,
    lat = -c.vx * fy + c.vy * fx;
  c.brake = false;
  if (thr > 0) fwd += c.m.acc * thr * dt;
  else if (thr < 0) {
    if (fwd > 0.2) {
      fwd -= c.m.acc * 2.4 * dt;
      c.brake = true;
    } else fwd -= c.m.acc * 0.6 * dt;
  }
  fwd = clamp(fwd, -c.m.max * 0.38, c.m.max);
  let drag = thr === 0 ? 0.986 : 0.996;
  const b = blockAt(c.x, c.y);
  if (
    b &&
    (b.type === 'parc' || b.type === 'cite') &&
    c.x > b.x0 + 20 &&
    c.x < b.x1 - 20 &&
    c.y > b.y0 + 20 &&
    c.y < b.y1 - 20
  )
    drag *= 0.975;
  fwd *= Math.pow(drag, dt);
  if (hb) {
    fwd *= Math.pow(0.985, dt);
    c.brake = true;
  }
  lat *= Math.pow(1 - (hb ? 0.03 : c.m.grip), dt);
  c.vx = fx * fwd - fy * lat;
  c.vy = fy * fwd + fx * lat;
  c.x += c.vx * dt;
  c.y += c.vy * dt;
  c.fwd = fwd;
  c.lat = lat;
}

export { carPhysics };
