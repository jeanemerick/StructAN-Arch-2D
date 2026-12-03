import { useId, type ReactNode } from 'react';
import type { Model } from '../model/types';
import { compileArcCurve } from '../model/curve';
import { liAt, type Effect, type InfluenceLine, type Vehicle, type VehiclePosition } from '../solver/influence';
import { modelBounds, toScreen, type Bounds, type Pt, type ViewT } from './geometry';
import { Arrow, Label } from './glyphs';
import { formatQuantity, formatValue } from './format';

/** O que o desenho mostra no modo de linhas de influência. */
export interface InfluenceOverlay {
  li: InfluenceLine;
  vehicle: Vehicle;
  /** Posição do trem-tipo a desenhar (máximo ou mínimo), ou nenhuma. */
  position: VehiclePosition | null;
}

const EFFORT_NAME = { N: 'Esforço normal', Q: 'Esforço cortante', M: 'Momento fletor' } as const;
const DIR_NAME = { fx: 'Reação horizontal', fy: 'Reação vertical', mz: 'Momento de reação' } as const;

/** Nome do efeito, para o painel e o desenho. */
export function effectLabel(model: Model, e: Effect): string {
  if (e.kind === 'reaction') return `${DIR_NAME[e.dir]} no nó ${e.nodeId}`;
  const k = model.members.find((q) => q.id === e.memberId);
  if (k?.kind === 'bar') {
    const a = model.nodes.find((n) => n.id === k.ni);
    const b = model.nodes.find((n) => n.id === k.nj);
    const L = a && b ? Math.hypot(b.x - a.x, b.y - a.y) : 0;
    return `${EFFORT_NAME[e.effort]} na barra ${k.id}, a ${formatValue(e.at * L)} m do nó ${k.ni}`;
  }
  return `${EFFORT_NAME[e.effort]} no arco ${e.memberId}, em x = ${formatValue(e.at)} m`;
}

/** Ponto do modelo onde está o efeito: o apoio ou a seção. */
export function effectPoint(model: Model, e: Effect): Pt | null {
  if (e.kind === 'reaction') {
    const n = model.nodes.find((q) => q.id === e.nodeId);
    return n ? { x: n.x, y: n.y } : null;
  }
  const k = model.members.find((q) => q.id === e.memberId);
  const a = k && model.nodes.find((n) => n.id === k.ni);
  const b = k && model.nodes.find((n) => n.id === k.nj);
  if (!k || !a || !b) return null;
  if (k.kind === 'bar') return { x: a.x + (b.x - a.x) * e.at, y: a.y + (b.y - a.y) * e.at };
  const c = compileArcCurve(k.expr, a.x, b.x);
  return { x: e.at, y: c.ok ? c.fn(e.at) : a.y + ((b.y - a.y) * (e.at - a.x)) / (b.x - a.x || 1) };
}

/**
 * Posição do diagrama no mundo: linha de base sob a estrutura (no sentido da gravidade), com
 * as ordenadas positivas desenhadas no sentido da força unitária, como a deformada de
 * Müller-Breslau.
 */
export function influenceFrame(model: Model, li: InfluenceLine): { y0: number; amp: number; maxAbs: number; bounds: Bounds } {
  const b = modelBounds(model);
  const span = Math.max(b.maxX - b.minX, b.maxY - b.minY, 1);
  const vals = li.points.map((p) => p.value);
  const max = Math.max(0, ...vals);
  const min = Math.min(0, ...vals);
  const maxAbs = Math.max(max, -min, 1e-12);
  const amp = 0.22 * span;
  const gap = 0.22 * span;
  const up = (amp * -min) / maxAbs; // parte negativa, desenhada para o lado da estrutura
  const y0 = b.minY - gap - up;
  const xs = li.points.map((p) => p.x);
  const bottom = y0 - (amp * max) / maxAbs;
  return {
    y0,
    amp,
    maxAbs,
    // à esquerda, espaço para o rótulo "LI (unidade)" da linha de base; acima, para o trem-tipo
    bounds: { minX: Math.min(b.minX, ...xs) - 0.16 * span, maxX: Math.max(b.maxX, ...xs), minY: bottom - 0.06 * span, maxY: b.maxY + 0.14 * span },
  };
}

/** y da estrutura na abscissa x, pelos pontos da LI (o caminho da carga). */
function pathY(li: InfluenceLine, x: number): number {
  const p = li.points;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i];
    const b = p[i + 1];
    if (x >= a.x - 1e-9 && x <= b.x + 1e-9) return b.x - a.x < 1e-9 ? a.y : a.y + ((b.y - a.y) * (x - a.x)) / (b.x - a.x);
  }
  return x < p[0].x ? p[0].y : p[p.length - 1].y;
}

/** Desenho da LI, da marca do efeito e do trem-tipo na posição crítica. */
export function InfluenceLayer({ model, ov, v }: { model: Model; ov: InfluenceOverlay; v: ViewT }) {
  const clip = useId().replace(/[^a-zA-Z0-9]/g, '');
  const { li } = ov;
  const P = li.points;
  if (P.length < 2) return null;
  const f = influenceFrame(model, li);
  const S = (x: number, val: number) => toScreen(v, x, f.y0 - (f.amp * val) / f.maxAbs);
  const b0 = toScreen(v, P[0].x, f.y0);
  const b1 = toScreen(v, P[P.length - 1].x, f.y0);
  const curve = P.map((p) => S(p.x, p.value));
  const poly = [b0, ...curve, b1].map((p) => `${p.x},${p.y}`).join(' ');
  const out: ReactNode[] = [];

  // sinais das áreas
  let run: { sign: number; i0: number; i1: number } | null = null;
  const runs: { sign: number; i0: number; i1: number }[] = [];
  P.forEach((p, i) => {
    const s = Math.abs(p.value) < 1e-9 * f.maxAbs ? 0 : Math.sign(p.value);
    if (s !== 0 && run && run.sign === s) run.i1 = i;
    else if (s !== 0) {
      run = { sign: s, i0: i, i1: i };
      runs.push(run);
    } else run = null;
  });
  const mkX = effectPoint(model, li.effect)?.x;
  for (const [ri, r] of runs.entries()) {
    // centroide da área do trecho (trapézios entre os vizinhos que tocam a linha de base)
    let A = 0;
    let Ax = 0;
    for (let i = Math.max(0, r.i0 - 1); i < Math.min(P.length - 1, r.i1 + 1); i++) {
      const a = P[i];
      const b = P[i + 1];
      const h = b.x - a.x;
      const va = Math.max(0, r.sign * a.value);
      const vb = Math.max(0, r.sign * b.value);
      if (h <= 0 || va + vb <= 0) continue;
      const ar = ((va + vb) / 2) * h;
      A += ar;
      Ax += ar * (a.x + (h * (va + 2 * vb)) / (3 * (va + vb)));
    }
    if (A <= 0) continue;
    const cx = Ax / A;
    const c = S(cx, liAt(li, cx) * 0.4);
    if (Math.abs(S(cx, liAt(li, cx)).y - b0.y) < 26) continue;
    // fora da chamada tracejada da seção
    const shift = mkX !== undefined && Math.abs(toScreen(v, mkX, 0).x - c.x) < 14 ? 16 : 0;
    out.push(
      <text
        key={`sg-${ri}`}
        x={c.x + shift}
        y={c.y}
        textAnchor="middle"
        dominantBaseline="middle"
        fill={r.sign > 0 ? 'var(--pos)' : 'var(--neg)'}
        style={{ fontSize: 20, fontWeight: 700 }}
        data-testid="li-sign"
      >
        {r.sign > 0 ? '+' : '−'}
      </text>,
    );
  }

  // ordenadas: saltos, extremos locais e o maior e o menor valor
  const labels: { i: number; anchor: 'start' | 'middle' | 'end' }[] = [];
  let iMax = 0;
  let iMin = 0;
  P.forEach((p, i) => {
    if (p.value > P[iMax].value) iMax = i;
    if (p.value < P[iMin].value) iMin = i;
  });
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    if (Math.abs(p.value) < 1e-9 * f.maxAbs) continue;
    const prev = P[i - 1];
    const next = P[i + 1];
    if (next && Math.abs(next.x - p.x) < 1e-9) {
      labels.push({ i, anchor: 'end' });
      continue;
    }
    if (prev && Math.abs(prev.x - p.x) < 1e-9) {
      labels.push({ i, anchor: 'start' });
      continue;
    }
    const lo = prev ? prev.value : 0;
    const hi = next ? next.value : 0;
    const ext = (p.value >= lo && p.value >= hi && (p.value > lo || p.value > hi)) || (p.value <= lo && p.value <= hi && (p.value < lo || p.value < hi));
    if (ext || i === iMax || i === iMin) labels.push({ i, anchor: 'middle' });
  }
  // sem sobreposição: perto demais na tela, fica o de maior valor absoluto
  const kept: { i: number; anchor: 'start' | 'middle' | 'end'; px: Pt }[] = [];
  for (const l of [...labels].sort((p, q) => Math.abs(P[q.i].value) - Math.abs(P[p.i].value))) {
    const px = S(P[l.i].x, P[l.i].value);
    if (l.anchor === 'middle' && kept.some((o) => Math.abs(o.px.x - px.x) < 44 && Math.abs(o.px.y - px.y) < 18)) continue;
    kept.push({ ...l, px });
  }
  for (const l of kept) {
    const val = P[l.i].value;
    const dy = val > 0 ? 15 : -7;
    const dx = l.anchor === 'end' ? -5 : l.anchor === 'start' ? 5 : 0;
    out.push(
      <Label key={`lv-${l.i}`} x={l.px.x + dx} y={l.px.y + dy} anchor={l.anchor} halo testid="li-value">
        {formatValue(val)}
      </Label>,
    );
  }

  // marca do efeito e chamada até o diagrama
  const mk = effectPoint(model, li.effect);
  if (mk) {
    const m = toScreen(v, mk.x, mk.y);
    const yTop = Math.min(...curve.filter((_, i) => Math.abs(P[i].x - mk.x) < 1e-6).map((p) => p.y), b0.y);
    out.push(<line key="call" x1={m.x} y1={m.y + 10} x2={m.x} y2={yTop} stroke="var(--accent)" strokeWidth={1} strokeDasharray="4 4" />);
    out.push(
      <g key="mark" data-testid="li-mark">
        <circle cx={m.x} cy={m.y} r={7} fill="none" stroke="var(--accent)" strokeWidth={2} />
        {li.effect.kind === 'section' && <line x1={m.x} y1={m.y - 13} x2={m.x} y2={m.y + 13} stroke="var(--accent)" strokeWidth={2} />}
      </g>,
    );
  }

  // trem-tipo na posição crítica
  const pos = ov.position;
  if (pos) {
    const q = ov.vehicle.q;
    if (q > 0) {
      // carga distribuída nos trechos de mesmo sinal do efeito procurado
      for (const [ri, r] of runs.entries()) {
        if (r.sign !== pos.sign) continue;
        const x0 = r.i0 > 0 ? P[r.i0 - 1].x : P[r.i0].x;
        const x1 = r.i1 + 1 < P.length ? P[r.i1 + 1].x : P[r.i1].x;
        const A = toScreen(v, x0, 0).x;
        const B = toScreen(v, x1, 0).x;
        const n = Math.max(2, Math.round((B - A) / 18));
        const tops: Pt[] = [];
        for (let j = 0; j <= n; j++) {
          const x = x0 + ((x1 - x0) * j) / n;
          const s = toScreen(v, x, pathY(li, x));
          tops.push({ x: s.x, y: s.y - 24 });
          out.push(<Arrow key={`qa-${ri}-${j}`} x1={s.x} y1={s.y - 24} x2={s.x} y2={s.y - 3} color="var(--load)" width={1.1} head={5} />);
        }
        out.push(<polyline key={`ql-${ri}`} points={tops.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--load)" strokeWidth={1.2} />);
        if (ri === runs.findIndex((o) => o.sign === pos.sign))
          out.push(
            <Label key={`qt-${ri}`} x={tops[0].x - 6} y={tops[0].y} anchor="end" color="var(--load)" halo>
              q = {formatQuantity(q)} kN/m
            </Label>,
          );
      }
    }
    // forças sobre a estrutura (rótulos próximos demais na tela viram um só: "3 × 100 kN")
    const on = ov.vehicle.loads
      .map((l, i) => ({ P: l.P, x: pos.xs[i] }))
      .filter((q): q is { P: number; x: number } => q.x !== undefined && q.x >= P[0].x - 1e-9 && q.x <= P[P.length - 1].x + 1e-9)
      .map((q) => ({ ...q, s: toScreen(v, q.x, pathY(li, q.x)) }))
      .sort((a, b) => a.s.x - b.s.x);
    const groups: (typeof on)[] = [];
    for (const q of on) {
      const g = groups[groups.length - 1];
      if (g && q.s.x - g[g.length - 1].s.x < 48) g.push(q);
      else groups.push([q]);
    }
    on.forEach((q, i) => {
      out.push(
        <g key={`vp-${i}`} data-testid="li-load">
          <Arrow x1={q.s.x} y1={q.s.y - 52} x2={q.s.x} y2={q.s.y - 3} color="var(--load)" width={2} />
        </g>,
      );
      // ordenada lida pela força
      const c = S(q.x, liAt(li, q.x, pos.side));
      out.push(<line key={`vo-${i}`} x1={c.x} y1={b0.y} x2={c.x} y2={c.y} stroke="var(--load)" strokeWidth={1} strokeDasharray="2 3" />);
      out.push(<circle key={`vd-${i}`} cx={c.x} cy={c.y} r={2.6} fill="var(--load)" />);
    });
    groups.forEach((g, gi) => {
      const same = g.every((q) => q.P === g[0].P);
      const text = g.length === 1 ? `${formatQuantity(g[0].P)} kN` : same ? `${g.length} × ${formatQuantity(g[0].P)} kN` : `${g.map((q) => formatQuantity(q.P)).join(' + ')} kN`;
      const cx = (g[0].s.x + g[g.length - 1].s.x) / 2;
      const top = Math.min(...g.map((q) => q.s.y)) - 57;
      out.push(
        <Label key={`vl-${gi}`} x={cx} y={top} color="var(--load)" halo>
          {text}
        </Label>,
      );
    });
  }

  return (
    <g data-testid="influence-layer">
      <defs>
        <clipPath id={`${clip}-p`}>
          <rect x={-1e5} y={b0.y} width={2e5} height={1e5} />
        </clipPath>
        <clipPath id={`${clip}-n`}>
          <rect x={-1e5} y={-1e5} width={2e5} height={1e5 + b0.y} />
        </clipPath>
      </defs>
      <polygon points={poly} fill="var(--pos)" fillOpacity={0.2} stroke="none" clipPath={`url(#${clip}-p)`} />
      <polygon points={poly} fill="var(--neg)" fillOpacity={0.2} stroke="none" clipPath={`url(#${clip}-n)`} />
      <line x1={b0.x} y1={b0.y} x2={b1.x} y2={b1.y} stroke="var(--outline)" strokeWidth={1.2} />
      <polyline points={curve.map((p) => `${p.x},${p.y}`).join(' ')} fill="none" stroke="var(--ink)" strokeWidth={1.6} strokeLinejoin="round" data-testid="li-curve" />
      <Label x={b0.x - 8} y={b0.y + 4} anchor="end" color="var(--muted)" halo>
        LI ({li.unit})
      </Label>
      {out}
    </g>
  );
}
