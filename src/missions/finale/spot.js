// Où se retrouvent les quatre pour la finale : trottoir sud du Trocadéro, face à la Seine (pur).
import { blocks } from '../../world/city.js';

const TROCA = blocks.flat().find((b) => b.type === 'trocadero');
const FINALE_AT = { x: (TROCA.x0 + TROCA.x1) / 2, y: TROCA.y1 - 22 };

export { FINALE_AT, TROCA };
