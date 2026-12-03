import { describe, it, expect } from 'vitest';
import { influenceLine, liAt, liAreas, defaultPath, type InfluenceLine } from '../src/solver/influence';
import { addFunicularArch } from '../src/model/ops';
import { analyze } from '../src/solver/analyze';
import { memberStations } from '../src/solver/diagrams';
import { validateModel } from '../src/model/validate';
import type { Model } from '../src/model/types';
import { addBar, addNode, beam, ok, PIN, refModel, ROLLER, setSupport, updateMember } from './helpers';

const li = (r: ReturnType<typeof influenceLine>): InfluenceLine => {
  if (!r.ok) throw new Error(r.error);
  return r.li;
};

/** Nós e barras dados por coordenadas; devolve o modelo e os ids. */
function frame(pts: [number, number][], bars: [number, number][], base: Model = refModel()) {
  let m = base;
  const n: string[] = [];
  for (const [x, y] of pts) {
    const r = addNode(m, x, y);
    m = r.model;
    n.push(r.id);
  }
  const b: string[] = [];
  for (const [i, j] of bars) {
    const r = addBar(m, n[i], n[j]);
    m = r.model;
    b.push(r.id);
  }
  return { m, n, b };
}

describe('revisão da etapa 3 — linhas de influência', () => {
  it('N no topo do pilar com a carga só na viga: LI contínua, sem salto falso no canto', () => {
    const { m: m0, n, b } = frame(
      [
        [0, 0],
        [0, 4],
        [6, 4],
        [6, 0],
      ],
      [
        [0, 1],
        [1, 2],
        [2, 3],
      ],
    );
    const m = setSupport(setSupport(m0, n[0], PIN), n[3], PIN);
    const L = li(influenceLine(m, { kind: 'section', memberId: b[0], at: 1, effort: 'N' }, [b[1]], 12));
    expect(L.points[0].x).toBe(0);
    expect(L.points[0].value).toBeCloseTo(-1, 9);
    // um só valor por abscissa
    expect(new Set(L.points.map((p) => p.x)).size).toBe(L.points.length);
  });

  it('vão sem barra no caminho: LI nula entre as vigas, áreas sem o vão', () => {
    const { m: m0, n, b } = frame(
      [
        [0, 0],
        [4, 0],
        [6, 0],
        [10, 0],
      ],
      [
        [0, 1],
        [2, 3],
      ],
    );
    let m = setSupport(setSupport(m0, n[0], PIN), n[1], ROLLER);
    m = setSupport(setSupport(m, n[2], PIN), n[3], ROLLER);
    expect(defaultPath(m)).toEqual(b);
    const L = li(influenceLine(m, { kind: 'reaction', nodeId: n[1], dir: 'fy' }, b, 8));
    expect(liAt(L, 5)).toBe(0);
    expect(liAt(L, 4, 'left')).toBeCloseTo(1, 9);
    expect(liAt(L, 4, 'right')).toBe(0);
    expect(liAreas(L).pos).toBeCloseTo(2, 9);
  });

  it('treliça: a força vai para os nós das barras; reação e N saem lineares entre os nós', () => {
    // Warren: banzo inferior 0–4–8, superior em (2; 2) e (6; 2)
    const { m: m0, n, b } = frame(
      [
        [0, 0],
        [4, 0],
        [8, 0],
        [2, 2],
        [6, 2],
      ],
      [
        [0, 1],
        [1, 2],
        [3, 4],
        [0, 3],
        [3, 1],
        [1, 4],
        [4, 2],
      ],
    );
    let m = m0;
    for (const id of b) m = updateMember(m, id, { behavior: 'axial' });
    m = setSupport(setSupport(m, n[0], PIN), n[2], ROLLER);
    const R = li(influenceLine(m, { kind: 'reaction', nodeId: n[0], dir: 'fy' }, [b[0], b[1]], 6));
    for (const x of [0, 1, 3, 4, 6.5, 8]) expect(liAt(R, x)).toBeCloseTo(1 - x / 8, 9);
    // N no banzo inferior 0–4 sob carga no nó central (4; 0): equilíbrio pelo nó superior (2; 2)
    const N = li(influenceLine(m, { kind: 'section', memberId: b[0], at: 0.5, effort: 'N' }, [b[0], b[1]], 6));
    // carga P = 1 no meio: R_A = 0,5; nó A: diagonal a 45°, N_banzo = R_A·(2/2) = +0,5 (tração)
    expect(liAt(N, 4)).toBeCloseTo(0.5, 6);
    // linear entre os nós
    expect(liAt(N, 2)).toBeCloseTo(0.25, 6);
  });

  it('seção a poucos milímetros da ponta da barra funciona (Q ≈ ±1)', () => {
    const { m: m0, nodes: n, bars: b } = beam([0, 10]);
    const m = setSupport(setSupport(m0, n[0], PIN), n[1], ROLLER);
    for (const at of [0.002, 0.001, 0.9995]) {
      const L = li(influenceLine(m, { kind: 'section', memberId: b[0], at, effort: 'Q' }, b, 24));
      expect(liAt(L, 5)).toBeCloseTo(at < 0.5 ? 0.5 : -0.5, 2);
    }
  });

  it('barra vertical no caminho é recusada com mensagem clara', () => {
    const { m: m0, n, b } = frame(
      [
        [0, 0],
        [0, 4],
        [6, 4],
      ],
      [
        [0, 1],
        [1, 2],
      ],
    );
    const m = setSupport(setSupport(m0, n[0], { rx: true, ry: true, rz: true }), n[2], ROLLER);
    const r = influenceLine(m, { kind: 'reaction', nodeId: n[0], dir: 'fy' }, b, 6);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/vertical/);
  });
});

describe('revisão da etapa 3 — linha de pressões', () => {
  const loads = { qi: 10, qj: 10, g: 0, points: [] as { x: number; P: number }[] };

  it('arco dividido num nó que já existia: apoios nas nascenças e carga em todos os trechos', () => {
    const base = addNode(refModel(), 10, 5).model;
    const r = addFunicularArch(base, { pi: { x: 0, y: 0 }, pj: { x: 20, y: 0 }, rise: 5, loads, nSeg: 20, sectionId: 's1', applyLoads: true, pinSupports: true });
    if ('error' in r) throw new Error(r.error);
    const sup = r.model.nodes.filter((q) => q.support).map((q) => q.x).sort((a, b) => a - b);
    expect(sup).toEqual([0, 20]);
    const arcs = r.model.members.filter((k) => k.kind === 'arc');
    expect(arcs.length).toBe(2);
    for (const k of arcs) expect(k.loads.length).toBe(1);
    const res = ok(analyze(r.model));
    const H = r.H;
    for (const k of arcs) for (const st of memberStations(r.model, res, k.id, 20)) expect(Math.abs(st.M)).toBeLessThan(1e-2 * H * 5);
  });

  it('duas forças na mesma abscissa somam no nó', () => {
    const r = addFunicularArch(refModel(), {
      pi: { x: 0, y: 0 },
      pj: { x: 20, y: 0 },
      rise: 5,
      loads: { qi: 0, qj: 0, g: 0, points: [{ x: 10, P: 50 }, { x: 10, P: 50 }] },
      nSeg: 20,
      sectionId: 's1',
      applyLoads: true,
      pinSupports: true,
    });
    if ('error' in r) throw new Error(r.error);
    expect(r.model.nodes.find((q) => q.x === 10)!.load!.fy).toBe(-100);
  });

  it('nó inicial à direita: q início vale no nó inicial', () => {
    const r = addFunicularArch(refModel(), {
      pi: { x: 20, y: 0 },
      pj: { x: 0, y: 0 },
      rise: 5,
      loads: { qi: 20, qj: 0, g: 0, points: [] },
      nSeg: 20,
      sectionId: 's1',
      applyLoads: true,
      pinSupports: true,
    });
    if ('error' in r) throw new Error(r.error);
    const arc = r.model.members.find((k) => k.kind === 'arc')!;
    // o arco corre da esquerda (x = 0) para a direita (x = 20): carga 0 em x = 0 e 20 em x = 20
    expect(arc.loads[0].qi).toBeCloseTo(0, 12);
    expect(arc.loads[0].qj).toBeCloseTo(-20, 12);
    // e a geometria é a funicular dessa carga: M ≈ 0
    const res = ok(analyze(r.model));
    for (const st of memberStations(r.model, res, arc.id, 40)) expect(Math.abs(st.M)).toBeLessThan(1e-2 * r.H * 5);
  });
});

describe('revisão da etapa 3 — mensagens', () => {
  it('seção sem EI numa barra inextensível: mensagem legível', () => {
    const { m: m0, nodes: n, bars: b } = beam([0, 5]);
    let m = updateMember(m0, b[0], { behavior: 'bending' });
    m = { ...m, sections: m.sections.map((s) => ({ ...s, shape: { kind: 'direct' as const, EA: 1e6, EI: 0 } })) };
    m = setSupport(setSupport(m, n[0], PIN), n[1], ROLLER);
    const msgs = validateModel(m).map((i) => i.message).join(' | ');
    expect(msgs).toMatch(/é inextensível\)/);
  });
});
