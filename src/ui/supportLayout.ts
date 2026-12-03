import type { Id, Model } from '../model/types';
import type { Pt } from './geometry';

/**
 * Onde desenhar os símbolos de apoio, mola e recalque de um nó, sempre fora das barras.
 * Direções na tela (x para a direita, y descendo), unitárias.
 * - vertical: lado do símbolo que restringe Y (apoio ou mola): descendo, ou subindo quando há barra descendo do nó;
 * - horizontal: lado do símbolo que restringe X: à esquerda, ou à direita quando há barra à esquerda;
 * - fixed: lado da "parede" do engaste: oposto às barras que chegam ao nó;
 * - spiral: centro da mola à rotação: no maior vão livre entre as barras e os outros símbolos.
 */
export interface SupportLayout {
  vertical: Pt;
  horizontal: Pt;
  fixed: Pt;
  spiral: Pt;
  /**
   * Quando barras ocupam os dois lados de uma direção (nó no meio de uma viga, por exemplo), a mola
   * dessa direção é desenhada paralela a ela, mas deslocada para fora da barra: deslocamento (tela)
   * do ponto de partida; nulo quando há lado livre.
   */
  verticalShift: Pt | null;
  horizontalShift: Pt | null;
}

const DOWN: Pt = { x: 0, y: 1 };
const UP: Pt = { x: 0, y: -1 };
const LEFT: Pt = { x: -1, y: 0 };
const RIGHT: Pt = { x: 1, y: 0 };

/** Direções (tela) das barras saindo do nó, a partir dos desenhos das barras no mundo. */
export function memberDirections(m: Model, nodeId: Id, polylines: Map<Id, Pt[]>): Pt[] {
  const out: Pt[] = [];
  for (const k of m.members) {
    if (k.ni !== nodeId && k.nj !== nodeId) continue;
    const pts = polylines.get(k.id);
    if (!pts || pts.length < 2) continue;
    const [a, b] = k.ni === nodeId ? [pts[0], pts[1]] : [pts[pts.length - 1], pts[pts.length - 2]];
    const dx = b.x - a.x;
    const dy = -(b.y - a.y); // mundo (y para cima) → tela (y descendo)
    const L = Math.hypot(dx, dy);
    if (L > 0) out.push({ x: dx / L, y: dy / L });
  }
  return out;
}

/** Candidato mais afastado das direções ocupadas (empate: o primeiro, que é o preferido). */
function freest(candidates: Pt[], taken: Pt[]): Pt {
  let best = candidates[0];
  let bestScore = -Infinity;
  for (const c of candidates) {
    const worst = taken.length ? Math.max(...taken.map((d) => c.x * d.x + c.y * d.y)) : -1;
    const score = -worst;
    if (score > bestScore + 1e-9) {
      best = c;
      bestScore = score;
    }
  }
  return best;
}

/** Bissetriz do maior vão angular entre as direções ocupadas. */
function widestGap(taken: Pt[], fallback: Pt): Pt {
  if (taken.length === 0) return fallback;
  const angs = taken.map((d) => Math.atan2(d.y, d.x)).sort((a, b) => a - b);
  let best = { gap: -1, mid: 0 };
  for (let i = 0; i < angs.length; i++) {
    const a = angs[i];
    const b = i + 1 < angs.length ? angs[i + 1] : angs[0] + 2 * Math.PI;
    if (b - a > best.gap) best = { gap: b - a, mid: (a + b) / 2 };
  }
  return { x: Math.cos(best.mid), y: Math.sin(best.mid) };
}

export function supportLayout(m: Model, nodeId: Id, polylines: Map<Id, Pt[]>): SupportLayout {
  const dirs = memberDirections(m, nodeId, polylines);
  const vertical = freest([DOWN, UP], dirs);
  const horizontal = freest([LEFT, RIGHT], dirs);
  let fixed = DOWN;
  if (dirs.length) {
    // oposto à média das barras, arredondado para a direção principal mais próxima
    const mx = -dirs.reduce((s, d) => s + d.x, 0);
    const my = -dirs.reduce((s, d) => s + d.y, 0);
    fixed = Math.abs(mx) > Math.abs(my) + 1e-9 ? (mx > 0 ? RIGHT : LEFT) : my < 0 ? UP : DOWN;
    // a parede não pode cair sobre uma barra
    if (dirs.some((d) => d.x * fixed.x + d.y * fixed.y > 0.9)) fixed = freest([DOWN, LEFT, RIGHT, UP], dirs);
  }
  const n = m.nodes.find((q) => q.id === nodeId);
  const s = n?.support;
  const others = [...dirs];
  if (s) {
    if (s.ry || (s.ky ?? 0) > 0) others.push(vertical);
    if (s.rx || (s.kx ?? 0) > 0) others.push(horizontal);
  }
  const spiral = widestGap(others, { x: Math.SQRT1_2, y: -Math.SQRT1_2 });
  const blocked = (d: Pt) => dirs.some((q) => q.x * d.x + q.y * d.y > 0.97);
  const SHIFT = 16;
  // com símbolo vertical no nó (apoio ou mola), a mola horizontal deslocada vai para o outro lado
  const hasVertical = !!s && (s.ry || (s.ky ?? 0) > 0);
  const horizontalShift = blocked(horizontal) ? { x: 0, y: (hasVertical ? -vertical.y : vertical.y) * SHIFT } : null;
  const verticalShift = blocked(vertical) ? { x: -horizontal.x * SHIFT, y: 0 } : null;
  return { vertical, horizontal, fixed, spiral, verticalShift, horizontalShift };
}

/** Ângulo (graus, sentido horário na tela) que leva a direção descendente da tela até `d`. */
export function rotationFromDown(d: Pt): number {
  return (Math.atan2(-d.x, d.y) * 180) / Math.PI;
}
