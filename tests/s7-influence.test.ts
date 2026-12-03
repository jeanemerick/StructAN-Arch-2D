import { describe, it, expect } from 'vitest';
import { influenceLine, liAt, liAreas, vehicleEnvelope, type InfluenceLine } from '../src/solver/influence';
import { addArcBetween, setNodeHinge, setSupport, splitMember } from '../src/model/ops';
import { beam, PIN, refModel, ROLLER } from './helpers';

function li(r: ReturnType<typeof influenceLine>): InfluenceLine {
  if (!r.ok) throw new Error(r.error);
  return r.li;
}
const close = (a: number, b: number, tol = 1e-9) => expect(Math.abs(a - b)).toBeLessThanOrEqual(tol * Math.max(1, Math.abs(b)));

/** Viga biapoiada de vão 10 m. */
function simple() {
  const { m: m0, nodes, bars } = beam([0, 10]);
  const m = setSupport(setSupport(m0, nodes[0], PIN), nodes[1], ROLLER);
  return { m, A: nodes[0], B: nodes[1], bar: bars[0] };
}

describe('S7 — linhas de influência', () => {
  it('viga biapoiada: LI de R_A = 1 − x/L', () => {
    const { m, A, bar } = simple();
    const L = li(influenceLine(m, { kind: 'reaction', nodeId: A, dir: 'fy' }, [bar], 10));
    for (const x of [0, 2, 5, 7.5, 10]) close(liAt(L, x), 1 - x / 10);
    expect(L.unit).toBe('kN/kN');
  });

  it('viga biapoiada: LI de M no meio do vão é o triângulo de pico L/4', () => {
    const { m, bar } = simple();
    const L = li(influenceLine(m, { kind: 'section', memberId: bar, at: 0.5, effort: 'M' }, [bar], 10));
    close(liAt(L, 5), 2.5);
    close(liAt(L, 2), 1);
    close(liAt(L, 8), 1);
    expect(L.unit).toBe('kN·m/kN');
  });

  it('viga biapoiada: LI de Q na seção x = 3 salta de −0,3 para 0,7', () => {
    const { m, bar } = simple();
    const L = li(influenceLine(m, { kind: 'section', memberId: bar, at: 0.3, effort: 'Q' }, [bar], 10));
    close(liAt(L, 1), -0.1);
    close(liAt(L, 6), 0.4);
    close(liAt(L, 3, 'left'), -0.3);
    close(liAt(L, 3, 'right'), 0.7);
  });

  it('viga contínua de dois vãos (5 + 5): LI de M no apoio central (Müller-Breslau)', () => {
    const { m: m0, nodes, bars } = beam([0, 5, 10]);
    const m = setSupport(setSupport(setSupport(m0, nodes[0], PIN), nodes[1], ROLLER), nodes[2], ROLLER);
    const L = li(influenceLine(m, { kind: 'section', memberId: bars[0], at: 1, effort: 'M' }, bars, 20));
    // carga no vão 1 a distância a do apoio A: M_B = −a(L² − a²)/(4L²) (EI constante)
    for (const a of [1.25, 2.5, 3.75]) close(liAt(L, a), (-a * (25 - a * a)) / 100, 1e-6);
    // simétrico no outro vão
    close(liAt(L, 7.5), liAt(L, 2.5), 1e-6);
  });

  it('arco triarticulado: LI do empuxo H = M₀(fecho)/f (triângulo de pico L/(4f))', () => {
    const r = addArcBetween(refModel(), { pi: { x: 0, y: 0 }, pj: { x: 6, y: 0 }, shape: 'parabola', rise: 1.5, nSeg: 20, sectionId: 's1' });
    if ('error' in r) throw new Error(r.error);
    const s = splitMember(r.model, r.id, 3);
    let m = setNodeHinge(s.model, s.nodeId, true);
    const A = m.members[0].ni;
    m = setSupport(setSupport(m, A, PIN), m.members[1].nj, PIN);
    const L = li(influenceLine(m, { kind: 'reaction', nodeId: A, dir: 'fx' }, m.members.map((k) => k.id), 8));
    close(liAt(L, 3), 6 / (4 * 1.5), 1e-4);
    close(liAt(L, 1.5), 1.5 / (2 * 1.5), 1e-4);
    close(liAt(L, 4.5), 0.5, 1e-4);
  });

  it('caminho que volta sobre si mesmo em x é recusado; seção fora da barra também', () => {
    const { m, bar, A } = simple();
    const r = influenceLine(m, { kind: 'section', memberId: bar, at: 1.5, effort: 'M' }, [bar]);
    expect(r.ok).toBe(false);
    expect(influenceLine(m, { kind: 'reaction', nodeId: A, dir: 'fy' }, []).ok).toBe(false);
  });
});

describe('S7 — trem-tipo', () => {
  it('3 forças de 100 kN a cada 1,5 m e q = 10 kN/m na viga de 10 m: M máx no meio = 725 kN·m', () => {
    const { m, bar } = simple();
    const L = li(influenceLine(m, { kind: 'section', memberId: bar, at: 0.5, effort: 'M' }, [bar], 20));
    const env = vehicleEnvelope(L, {
      loads: [
        { P: 100, d: 0 },
        { P: 100, d: 1.5 },
        { P: 100, d: 3 },
      ],
      q: 10,
    });
    close(env.max.value, 725, 1e-9);
    close(env.min.value, 0);
    // a força do meio do veículo sobre o pico
    expect(env.max.xs.some((x) => Math.abs(x - 5) < 1e-9)).toBe(true);
    close(liAreas(L).pos, 12.5);
  });

  it('viga contínua: a envoltória pega o máximo positivo e o mínimo negativo, com q só nas áreas de mesmo sinal', () => {
    const { m: m0, nodes, bars } = beam([0, 5, 10]);
    const m = setSupport(setSupport(setSupport(m0, nodes[0], PIN), nodes[1], ROLLER), nodes[2], ROLLER);
    const L = li(influenceLine(m, { kind: 'section', memberId: bars[0], at: 0.4, effort: 'M' }, bars, 20));
    const { pos, neg } = liAreas(L);
    expect(pos).toBeGreaterThan(0);
    expect(neg).toBeLessThan(0);
    const env = vehicleEnvelope(L, { loads: [{ P: 50, d: 0 }], q: 8 });
    const peak = Math.max(...L.points.map((p) => p.value));
    const low = Math.min(...L.points.map((p) => p.value));
    close(env.max.value, 50 * peak + 8 * pos, 1e-9);
    close(env.min.value, 50 * low + 8 * neg, 1e-9);
  });
});

describe('S7 — caminho padrão', () => {
  it('pórtico: só a viga; arco atirantado: o arco (o mais alto), sem o tirante', async () => {
    const { defaultPath } = await import('../src/solver/influence');
    const { addBar } = await import('../src/model/ops');
    const { m: m0, nodes, bars } = beam([0, 10]);
    expect(defaultPath(m0)).toEqual(bars);
    const r = addArcBetween(refModel(), { pi: { x: 0, y: 0 }, pj: { x: 6, y: 0 }, shape: 'parabola', rise: 1.5, nSeg: 20, sectionId: 's1' });
    if ('error' in r) throw new Error(r.error);
    const { model: m } = addBar(r.model, r.model.nodes[0].id, r.model.nodes[1].id, 's1');
    expect(m.members).toHaveLength(2);
    expect(defaultPath(m)).toEqual([r.id]);
    void nodes;
  });
});

describe('S7 — barras inextensíveis divididas pela carga móvel', () => {
  it('pórtico de duas águas com tirantes (barras inextensíveis): a LI sai com qualquer número de posições', async () => {
    const { examples } = await import('../src/model/examples');
    const { defaultPath } = await import('../src/solver/influence');
    const m = examples.find((e) => e.slug === 'portico-duas-aguas-tirantes')!.build();
    const p = defaultPath(m);
    for (const n of [24, 60]) {
      const r = influenceLine(m, { kind: 'section', memberId: p[0], at: 0.5, effort: 'M' }, p, n);
      expect(r.ok).toBe(true);
    }
  });
});
