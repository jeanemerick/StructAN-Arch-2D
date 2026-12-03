import { describe, it, expect } from 'vitest';
import { compileArcCurve } from '../src/model/curve';
import { equationFrom, tableSegments, type FnParams } from '../src/model/presets';
import { addArcFromTable, setSupport } from '../src/model/ops';
import { analyze } from '../src/solver/analyze';
import { memberPolyline } from '../src/ui/geometry';
import { ok, PIN, refModel } from './helpers';

const P0: FnParams = { coefs: [0], A: 1, k: 1, phi: 0, c: 0, b: 1, a: 10, x0: 0, text: 'x' };
const at = (expr: string, x: number, xi = -10, xj = 10) => {
  const c = compileArcCurve(expr, xi, xj);
  if (!c.ok) throw new Error(c.error);
  return c.fn(x);
};

describe('S5 — natureza da equação', () => {
  it('polinomial de grau n: a0 + a1·x + … + an·xⁿ', () => {
    const e = equationFrom('polynomial', { ...P0, coefs: [1.5, -2, 0, 0.25] });
    for (const x of [-2, 0.5, 3]) expect(at(e, x)).toBeCloseTo(1.5 - 2 * x + 0.25 * x ** 3, 12);
    // a parábola de vão 6 e altura 1,5: y = x − x²/6
    expect(at(equationFrom('polynomial', { ...P0, coefs: [0, 1, -1 / 6] }), 3, 0, 6)).toBeCloseTo(1.5, 12);
  });

  it('senoidal, exponencial, logarítmica e cosseno hiperbólico', () => {
    const p = { ...P0, A: 2, k: 0.5, phi: -0.3, c: 1, b: 3, a: 4, x0: 1 };
    expect(at(equationFrom('sine', p), 1.2)).toBeCloseTo(1 + 2 * Math.sin(0.5 * 1.2 - 0.3), 12);
    expect(at(equationFrom('exponential', p), 1.2)).toBeCloseTo(1 + 2 * Math.exp(0.6), 12);
    expect(at(equationFrom('logarithmic', p), 1.2, 0, 5)).toBeCloseTo(1 + 2 * Math.log(0.6 + 3), 12);
    expect(at(equationFrom('cosh', p), 1.2)).toBeCloseTo(1 - 4 * Math.cosh((1.2 - 1) / 4), 12);
  });

  it('livre: o texto digitado', () => {
    expect(equationFrom('free', { ...P0, text: 'sqrt(25-x^2)' })).toBe('sqrt(25-x^2)');
  });
});

describe('S5 — arco por tabela de coordenadas', () => {
  it('sem comprimento informado: trechos retos (menor distância entre os pontos)', () => {
    const segs = tableSegments([
      { x: 0, y: 0 },
      { x: 3, y: 1.5 },
      { x: 6, y: 0 },
    ]);
    expect(segs.map((s) => s.kind)).toEqual(['straight', 'straight']);
    expect(segs[0].length).toBeCloseTo(Math.hypot(3, 1.5), 12);
  });

  it('com comprimento maior que a distância: arco de circunferência com esse comprimento, pelos dois pontos, curvado para cima', () => {
    const chord = Math.hypot(3, 1.5);
    const [s] = tableSegments([
      { x: 0, y: 0, len: chord * 1.05 },
      { x: 3, y: 1.5 },
    ]);
    expect(s.kind).toBe('circle');
    const c = compileArcCurve(s.expr!, 0, 3);
    if (!c.ok) throw new Error(c.error);
    expect(c.fn(0)).toBeCloseTo(0, 9);
    expect(c.fn(3)).toBeCloseTo(1.5, 9);
    // acima da corda no meio
    expect(c.fn(1.5)).toBeGreaterThan(0.75);
    // comprimento do arco = o informado
    let L = 0;
    let py = c.fn(0);
    const N = 20000;
    for (let i = 1; i <= N; i++) {
      const x = (3 * i) / N;
      const y = c.fn(x);
      L += Math.hypot(3 / N, y - py);
      py = y;
    }
    expect(L).toBeCloseTo(chord * 1.05, 5);
  });

  it('pontos fora de ordem e comprimento informado no trecho certo', () => {
    const segs = tableSegments([
      { x: 6, y: 0, len: null },
      { x: 3, y: 1.5, len: 3.6 },
      { x: 0, y: 0 },
    ]);
    expect(segs[0].kind).toBe('straight');
    expect(segs[1].kind).toBe('circle');
    expect(segs[1].P.x).toBe(0);
  });

  it('erros claros: comprimento menor que a distância, pontos coincidentes, trecho vertical curvo, um ponto só', () => {
    expect(() => tableSegments([{ x: 0, y: 0, len: 1 }, { x: 3, y: 0 }])).toThrow(/não pode ser menor/);
    expect(() => tableSegments([{ x: 0, y: 0 }, { x: 0, y: 0 }])).toThrow(/coincidem/);
    expect(() => tableSegments([{ x: 0, y: 0, len: 5 }, { x: 0, y: 3 }])).toThrow(/vertical/);
    expect(() => tableSegments([{ x: 0, y: 0 }])).toThrow(/dois pontos/);
    expect(() => tableSegments([{ x: 0, y: 0, len: 5.5 }, { x: 3, y: 0 }])).toThrow(/passaria da vertical/);
  });

  it('cria nós, barras e arcos ligados entre si; a estrutura analisa', () => {
    const chord = Math.hypot(3, 1.5);
    const r = addArcFromTable(refModel(), {
      rows: [
        { x: 0, y: 0, len: chord * 1.04 },
        { x: 3, y: 1.5 },
        { x: 6, y: 0 },
      ],
      nSeg: 12,
      sectionId: 's1',
    });
    if ('error' in r) throw new Error(r.error);
    let m = r.model;
    expect(m.nodes).toHaveLength(3);
    expect(m.members.map((k) => k.kind).sort()).toEqual(['arc', 'bar']);
    const arc = m.members.find((k) => k.kind === 'arc')!;
    const poly = memberPolyline(m, arc);
    let L = 0;
    for (let i = 1; i < poly.length; i++) L += Math.hypot(poly[i].x - poly[i - 1].x, poly[i].y - poly[i - 1].y);
    expect(L).toBeCloseTo(chord * 1.04, 3);
    m = setSupport(setSupport(m, m.nodes[0].id, PIN), m.nodes[2].id, PIN);
    m = { ...m, nodes: m.nodes.map((q) => (q.x === 3 ? { ...q, load: { fx: 0, fy: -10, mz: 0 } } : q)) };
    expect(ok(analyze(m)).reactions).toHaveLength(2);
  });
});
