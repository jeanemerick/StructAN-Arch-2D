import { describe, it, expect } from 'vitest';
import { compileArcCurve } from '../src/model/curve';
import { funicularArch } from '../src/model/funicular';
import { catenary } from '../src/model/presets';
import { addFunicularArch, updateMember, updateSection } from '../src/model/ops';
import { substituteX } from '../src/expr/parser';
import { analyze } from '../src/solver/analyze';
import { memberStations } from '../src/solver/diagrams';
import { expectEquilibrium, ok, reaction, refModel } from './helpers';

const fn = (expr: string, xi: number, xj: number) => {
  const c = compileArcCurve(expr, xi, xj);
  if (!c.ok) throw new Error(c.error);
  return c.fn;
};
const none = { qi: 0, qj: 0, g: 0, points: [] as { x: number; P: number }[] };

describe('S6 — arco funicular (linha de pressões): geometria', () => {
  it('carga uniforme por projeção: parábola y = 4f·x(L − x)/L² e H = qL²/(8f)', () => {
    const r = funicularArch({ x: 0, y: 0 }, { x: 6, y: 0 }, 1.5, { ...none, qi: 10, qj: 10 });
    const y = fn(r.expr, 0, 6);
    for (const x of [0, 1, 2.5, 3, 4.2, 6]) expect(y(x)).toBeCloseTo((4 * 1.5 * x * (6 - x)) / 36, 12);
    expect(r.H).toBeCloseTo((10 * 36) / (8 * 1.5), 12);
  });

  it('força concentrada no meio: dois trechos retos (triângulo)', () => {
    const r = funicularArch({ x: 0, y: 0 }, { x: 6, y: 0 }, 1.5, { ...none, points: [{ x: 3, P: 100 }] });
    const y = fn(r.expr, 0, 6);
    expect(y(3)).toBeCloseTo(1.5, 12);
    expect(y(1.5)).toBeCloseTo(0.75, 12);
    expect(y(4.5)).toBeCloseTo(0.75, 12);
    expect(r.H).toBeCloseTo((100 * 6) / (4 * 1.5), 12);
    expect(r.pointXs).toEqual([3]);
  });

  it('peso próprio por comprimento: catenária (iteração)', () => {
    const r = funicularArch({ x: 0, y: 0 }, { x: 10, y: 0 }, 2.5, { ...none, g: 5 });
    expect(r.expr.startsWith('tabela(')).toBe(true);
    const y = fn(r.expr, 0, 10);
    const yc = fn(catenary(0, 0, 10, 2.5), 0, 10);
    for (const x of [0.5, 2, 5, 7.3, 9.5]) expect(Math.abs(y(x) - yc(x))).toBeLessThan(2e-4);
  });

  it('nascenças em níveis diferentes: altura medida da corda, no meio do vão', () => {
    const r = funicularArch({ x: 0, y: 0 }, { x: 8, y: 2 }, 1.5, { ...none, qi: 10, qj: 4 });
    const y = fn(r.expr, 0, 8);
    expect(y(0)).toBeCloseTo(0, 12);
    expect(y(8)).toBeCloseTo(2, 12);
    expect(y(4)).toBeCloseTo(1 + 1.5, 12);
  });

  it('a curva tabelada também se desloca na duplicação (o argumento x é trocado)', () => {
    const r = funicularArch({ x: 0, y: 0 }, { x: 10, y: 0 }, 2.5, { ...none, g: 5 });
    const shifted = `3+(${substituteX(r.expr, '(x-20)')})`;
    const y0 = fn(r.expr, 0, 10);
    const y1 = fn(shifted, 20, 30);
    expect(y1(25)).toBeCloseTo(y0(5) + 3, 12);
  });

  it('erros claros', () => {
    expect(() => funicularArch({ x: 0, y: 0 }, { x: 6, y: 0 }, 1.5, none)).toThrow(/ao menos uma carga/);
    expect(() => funicularArch({ x: 0, y: 0 }, { x: 6, y: 0 }, 1.5, { ...none, points: [{ x: 7, P: 10 }] })).toThrow(/fora do vão/);
    expect(() => funicularArch({ x: 0, y: 0 }, { x: 0, y: 3 }, 1.5, { ...none, qi: 1, qj: 1 })).toThrow(/abscissas/);
    expect(() => funicularArch({ x: 0, y: 0 }, { x: 6, y: 0 }, 1.5, { ...none, qi: -1, qj: -1 })).toThrow(/sentido da gravidade/);
  });
});

describe('S6 — o arco funicular analisado sob as próprias cargas fica só com esforço normal', () => {
  function build(loads: Parameters<typeof funicularArch>[3], nSeg = 60) {
    let m = updateSection(refModel(), 's1', { shape: { kind: 'generic', A: 0.12, I: 0.0016 } });
    const r = addFunicularArch(m, { pi: { x: 0, y: 0 }, pj: { x: 12, y: 0 }, rise: 3, loads, nSeg, sectionId: 's1', applyLoads: true, pinSupports: true });
    if ('error' in r) throw new Error(r.error);
    m = r.model;
    // inextensível: sem o encurtamento elástico, o funicular dá M = 0 exato (a menos da discretização)
    for (const id of r.ids) m = updateMember(m, id, { behavior: 'bending' });
    const res = ok(analyze(m));
    expectEquilibrium(m, res);
    const maxM = Math.max(...m.members.flatMap((k) => memberStations(m, res, k.id).map((p) => Math.abs(p.M))));
    return { m, res, maxM, H: r.H };
  }

  it('carga linear por projeção e duas forças concentradas: M ≈ 0 e empuxo = H do gerador', () => {
    const { m, res, maxM, H } = build({ qi: 8, qj: 14, g: 0, points: [{ x: 4, P: 30 }, { x: 9, P: 20 }] });
    expect(maxM).toBeLessThan(1e-3 * H * 3);
    expect(Math.abs(reaction(res, m.members[0].ni).fx - H) / H).toBeLessThan(1e-3);
  });

  it('peso próprio e força concentrada (curva tabelada): M pequeno diante de H·f', () => {
    const { maxM, H } = build({ qi: 0, qj: 0, g: 6, points: [{ x: 6, P: 40 }] }, 80);
    expect(maxM).toBeLessThan(2e-2 * H * 3);
  });
});
