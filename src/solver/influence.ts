import type { Id, Model } from '../model/types';
import { splitMember } from '../model/ops';
import { compileArcCurve } from '../model/curve';
import { analyze } from './analyze';
import { memberStations } from './diagrams';

/**
 * Linhas de influência e trem-tipo.
 *
 * A linha de influência (LI) de um efeito (reação de apoio, ou N, Q ou M numa seção) é o valor
 * desse efeito quando uma força unitária vertical, no sentido da gravidade (1 kN), percorre o
 * caminho da carga móvel. Cada posição é calculada pela análise da estrutura sem as outras ações,
 * com um nó inserido no ponto da força. Na seção, o efeito é lido do lado esquerdo (fim do trecho
 * que chega à seção); o salto de Q aparece com os dois limites.
 */

export type Effect =
  | { kind: 'reaction'; nodeId: Id; dir: 'fx' | 'fy' | 'mz' }
  | { kind: 'section'; memberId: Id; /** Barra: fração 0–1 do comprimento; arco: abscissa x. */ at: number; effort: 'N' | 'Q' | 'M' };

export interface InfluencePoint {
  memberId: Id;
  x: number;
  y: number;
  value: number;
}

export interface InfluenceLine {
  effect: Effect;
  /** Pontos em ordem de x (abscissa da força), com os dois limites nos saltos. */
  points: InfluencePoint[];
  /** Unidade do efeito por kN de força. */
  unit: string;
}

/** Modelo só com a estrutura: sem ações nodais, cargas distribuídas, temperatura nem recalques. */
function bare(m: Model): Model {
  return {
    ...m,
    nodes: m.nodes.map((n) => {
      const { load: _l, ...rest } = n;
      if (!rest.support) return rest;
      const { dx: _x, dy: _y, dz: _z, ...s } = rest.support;
      return { ...rest, support: s };
    }),
    members: m.members.map((k) => {
      const { thermal: _t, ...rest } = k;
      return { ...rest, loads: [] };
    }),
  };
}

const memberRange = (m: Model, id: Id) => {
  const k = m.members.find((q) => q.id === id)!;
  const a = m.nodes.find((n) => n.id === k.ni)!;
  const b = m.nodes.find((n) => n.id === k.nj)!;
  return { k, a, b };
};

/** Ponto (x, y) do membro no parâmetro t (barra: fração; arco: fração em x). */
function pointAt(m: Model, id: Id, t: number): { x: number; y: number } {
  const { k, a, b } = memberRange(m, id);
  if (k.kind === 'bar') return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  const c = compileArcCurve(k.expr, a.x, b.x);
  const x = a.x + (b.x - a.x) * t;
  return { x, y: c.ok ? c.fn(x) : a.y + (b.y - a.y) * t };
}

/** Insere um nó no membro no parâmetro t; devolve o modelo e o nó (ou o nó da ponta). */
function nodeAt(m: Model, id: Id, t: number): { model: Model; node: Id; pieces: [Id, Id] | null } {
  const { k, a, b } = memberRange(m, id);
  if (t <= 1e-9) return { model: m, node: k.ni, pieces: null };
  if (t >= 1 - 1e-9) return { model: m, node: k.nj, pieces: null };
  const at = k.kind === 'bar' ? t : a.x + (b.x - a.x) * t;
  const before = new Set(m.members.map((q) => q.id));
  const s = splitMember(m, id, at);
  const second = s.model.members.find((q) => !before.has(q.id))!.id;
  return { model: s.model, node: s.nodeId, pieces: [id, second] };
}

function effectUnit(e: Effect): string {
  if (e.kind === 'reaction') return e.dir === 'mz' ? 'kN·m/kN' : 'kN/kN';
  return e.effort === 'M' ? 'kN·m/kN' : 'kN/kN';
}

/**
 * Linha de influência do efeito ao longo do caminho (barras e arcos por onde passa a carga
 * móvel), com `perMember` trechos por membro.
 */
export function influenceLine(model: Model, effect: Effect, path: Id[], perMember = 24): { ok: true; li: InfluenceLine } | { ok: false; error: string } {
  if (path.length === 0) return { ok: false, error: 'Escolha ao menos uma barra ou arco para o caminho da carga móvel' };
  let base = bare(model);
  // seção: um nó permanente no ponto, para ler o efeito do lado esquerdo
  let leftPiece: Id | null = null;
  let leftAtStart = false;
  if (effect.kind === 'section') {
    const k = base.members.find((q) => q.id === effect.memberId);
    if (!k) return { ok: false, error: 'Escolha a barra da seção' };
    const { a, b } = memberRange(base, k.id);
    const t = k.kind === 'bar' ? effect.at : (effect.at - a.x) / (b.x - a.x);
    if (!(t >= 0 && t <= 1)) return { ok: false, error: 'A posição da seção está fora da barra' };
    if (t <= 1e-9) {
      leftPiece = k.id;
      leftAtStart = true;
    } else {
      const s = nodeAt(base, k.id, t);
      base = s.model;
      leftPiece = s.pieces ? s.pieces[0] : k.id;
    }
  } else {
    const n = model.nodes.find((q) => q.id === effect.nodeId);
    if (!n?.support) return { ok: false, error: 'Escolha um nó com apoio' };
  }
  // o caminho, já com a seção inserida (o membro da seção pode ter virado dois)
  const pathNow = new Set<Id>();
  for (const id of path) {
    pathNow.add(id);
    if (effect.kind === 'section' && id === effect.memberId) for (const q of base.members) if (!model.members.some((o) => o.id === q.id)) pathNow.add(q.id);
  }
  const ranges = [...pathNow].map((id) => {
    const { a, b } = memberRange(base, id);
    return { id, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x) };
  });
  for (let i = 0; i < ranges.length; i++)
    for (let j = i + 1; j < ranges.length; j++) {
      const o = Math.min(ranges[i].x1, ranges[j].x1) - Math.max(ranges[i].x0, ranges[j].x0);
      if (o > 1e-6) return { ok: false, error: 'O caminho da carga móvel precisa avançar em x (as barras escolhidas não podem se sobrepor na horizontal)' };
    }
  const read = (m: Model, res: Extract<ReturnType<typeof analyze>, { ok: true }>, piece: Id): number => {
    if (effect.kind === 'reaction') {
      const r = res.reactions.find((q) => q.nodeId === effect.nodeId);
      return r ? r[effect.dir] : 0;
    }
    const st = memberStations(m, res, piece, 2);
    const p = leftAtStart ? st[0] : st[st.length - 1];
    return p[effect.effort];
  };
  const pts: (InfluencePoint & { ord: number })[] = [];
  const cutNode = effect.kind === 'section' ? (() => {
    const k = base.members.find((q) => q.id === leftPiece)!;
    return leftAtStart ? k.ni : k.nj;
  })() : null;
  for (const id of pathNow) {
    const k = base.members.find((q) => q.id === id)!;
    const ts = Array.from({ length: perMember + 1 }, (_, i) => i / perMember);
    for (const t of ts) {
      const s = nodeAt(base, id, t);
      const m = { ...s.model, nodes: s.model.nodes.map((n) => (n.id === s.node ? { ...n, load: { fx: 0, fy: -1, mz: 0 } } : n)) };
      const res = analyze(m);
      if (!res.ok) return { ok: false, error: res.issues[0]?.message ?? 'Estrutura instável' };
      const p = pointAt(base, id, t);
      // se a força caiu no próprio trecho da seção, a ponta que chega à seção pode ter ido para o
      // segundo pedaço
      const piece = id === leftPiece && s.pieces && !leftAtStart ? s.pieces[1] : leftPiece!;
      const value = read(m, res, piece);
      if (effect.kind === 'section' && s.node === cutNode && effect.effort !== 'M') {
        // força exatamente na seção: N e Q saltam. Passando a força do trecho depois do corte para o
        // trecho antes dele, a força que um trecho faz no outro muda de (0, +1) kN; nos eixos da seção,
        // ΔN = ty e ΔQ = −tx.
        const st = memberStations(m, res, piece, 2);
        const c = leftAtStart ? st[0] : st[st.length - 1];
        const delta = effect.effort === 'N' ? c.ty : -c.tx;
        const before = leftAtStart ? value : value + delta;
        const after = leftAtStart ? value - delta : value;
        const [lv, rv] = c.tx >= 0 ? [before, after] : [after, before];
        pts.push({ memberId: k.id, x: p.x, y: p.y, value: lv, ord: 0 });
        pts.push({ memberId: k.id, x: p.x, y: p.y, value: rv, ord: 1 });
        continue;
      }
      pts.push({ memberId: k.id, x: p.x, y: p.y, value, ord: 1 });
    }
  }
  pts.sort((p, q) => p.x - q.x || p.ord - q.ord);
  // tira repetições exatas (pontas comuns de membros vizinhos)
  const out: InfluencePoint[] = [];
  for (const { ord: _o, ...p } of pts) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 1e-9 && Math.abs(last.value - p.value) < 1e-9) continue;
    // pontos repetidos da seção (pontas dos dois trechos): mantém só o par de limites
    if (out.length >= 2 && Math.abs(out[out.length - 2].x - p.x) < 1e-9 && Math.abs(last.x - p.x) < 1e-9) continue;
    out.push(p);
  }
  return { ok: true, li: { effect, points: out, unit: effectUnit(effect) } };
}

/** Valor da LI na abscissa x (interpolação linear; fora do caminho, zero). */
export function liAt(li: InfluenceLine, x: number, side: 'left' | 'right' = 'right'): number {
  const p = li.points;
  if (p.length === 0 || x < p[0].x - 1e-9 || x > p[p.length - 1].x + 1e-9) return 0;
  // no salto (duas ordenadas no mesmo x), o lado pedido
  for (let i = 0; i + 1 < p.length; i++) {
    if (p[i + 1].x - p[i].x < 1e-6 && Math.abs(x - p[i].x) < 1e-6) return side === 'left' ? p[i].value : p[i + 1].value;
  }
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i];
    const b = p[i + 1];
    if (b.x - a.x < 1e-6) continue;
    if (x >= a.x - 1e-12 && x <= b.x + 1e-12) return a.value + ((b.value - a.value) * (x - a.x)) / (b.x - a.x);
  }
  return p[p.length - 1].value;
}

/** Áreas positiva e negativa da LI (para a carga distribuída do trem-tipo). */
export function liAreas(li: InfluenceLine): { pos: number; neg: number } {
  let pos = 0;
  let neg = 0;
  const p = li.points;
  for (let i = 0; i + 1 < p.length; i++) {
    const a = p[i];
    const b = p[i + 1];
    const h = b.x - a.x;
    if (h <= 0) continue;
    if (a.value * b.value >= 0) {
      const area = ((a.value + b.value) / 2) * h;
      if (area >= 0) pos += area;
      else neg += area;
    } else {
      const t = a.value / (a.value - b.value);
      const area1 = (a.value / 2) * t * h;
      const area2 = (b.value / 2) * (1 - t) * h;
      for (const ar of [area1, area2]) {
        if (ar >= 0) pos += ar;
        else neg += ar;
      }
    }
  }
  return { pos, neg };
}

export interface Vehicle {
  /** Forças concentradas (kN, no sentido da gravidade) e a distância de cada uma à primeira (m). */
  loads: { P: number; d: number }[];
  /** Carga distribuída (kN/m), aplicada onde aumenta o efeito procurado. */
  q: number;
}

export interface VehiclePosition {
  value: number;
  /** Abscissas das forças concentradas nessa posição. */
  xs: number[];
  /** Trechos onde a carga distribuída foi aplicada: os de sinal favorável. */
  sign: 1 | -1;
  /** Lado lido nos saltos da LI (força sobre a seção). */
  side: 'left' | 'right';
}

/**
 * Envoltória do trem-tipo sobre a LI: o maior e o menor valor do efeito. As forças concentradas
 * são postas nas posições críticas (alguma força sobre um vértice da LI, que é poligonal), nos
 * dois sentidos de marcha; a carga distribuída entra nas áreas de mesmo sinal do efeito procurado.
 */
export function vehicleEnvelope(li: InfluenceLine, v: Vehicle): { max: VehiclePosition; min: VehiclePosition } {
  const { pos, neg } = liAreas(li);
  const vx = [...new Set(li.points.map((p) => p.x))];
  const ds = v.loads.map((l) => l.d);
  type Pick = { value: number; xs: number[]; side: 'left' | 'right' };
  let best: { max: Pick; min: Pick } = { max: { value: -Infinity, xs: [], side: 'right' }, min: { value: Infinity, xs: [], side: 'right' } };
  for (const dir of [1, -1]) {
    for (const vert of vx) {
      for (const d0 of ds) {
        const x0 = vert - dir * d0;
        const xs = ds.map((d) => x0 + dir * d);
        for (const side of ['left', 'right'] as const) {
          const val = v.loads.reduce((s, l, i) => s + l.P * liAt(li, xs[i], side), 0);
          if (val > best.max.value) best = { ...best, max: { value: val, xs, side } };
          if (val < best.min.value) best = { ...best, min: { value: val, xs, side } };
        }
      }
    }
  }
  // o veículo também pode ficar fora da estrutura (efeito nulo)
  // ruído numérico (ordenadas ~1e-16 sobre um apoio) não conta como efeito
  const tol = 1e-9 * Math.max(1e-300, ...li.points.map((p) => Math.abs(p.value))) * v.loads.reduce((s, l) => s + Math.abs(l.P), 0);
  if (!(best.max.value > tol)) best = { ...best, max: { value: 0, xs: [], side: 'right' } };
  if (!(best.min.value < -tol)) best = { ...best, min: { value: 0, xs: [], side: 'right' } };
  return {
    max: { ...best.max, value: best.max.value + v.q * pos, sign: 1 },
    min: { ...best.min, value: best.min.value + v.q * neg, sign: -1 },
  };
}

/**
 * Caminho padrão da carga móvel: barras e arcos que avançam em x, sem sobreposição na horizontal,
 * preferindo os mais altos (o tabuleiro ou o próprio arco, e não os pilares nem o tirante).
 */
export function defaultPath(m: Model): Id[] {
  const cand = m.members
    .map((k) => {
      const { a, b } = memberRange(m, k.id);
      const mid = pointAt(m, k.id, 0.5);
      return { id: k.id, x0: Math.min(a.x, b.x), x1: Math.max(a.x, b.x), ym: Math.max(mid.y, (a.y + b.y) / 2) };
    })
    .filter((c) => c.x1 - c.x0 > 1e-6)
    .sort((p, q) => q.ym - p.ym || p.x0 - q.x0);
  const chosen: typeof cand = [];
  for (const c of cand) if (chosen.every((o) => Math.min(o.x1, c.x1) - Math.max(o.x0, c.x0) <= 1e-6)) chosen.push(c);
  return chosen.sort((p, q) => p.x0 - q.x0).map((c) => c.id);
}
