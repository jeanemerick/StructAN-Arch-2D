import { describe, it, expect } from 'vitest';
import { addBar, addNode, setSupport } from '../src/model/ops';
import type { Model } from '../src/model/types';
import { memberPolyline } from '../src/ui/geometry';
import { rotationFromDown, supportLayout } from '../src/ui/supportLayout';
import { refModel } from './helpers';

function frame(points: [number, number][], bars: [number, number][]): { m: Model; ids: string[] } {
  let m = refModel();
  const ids: string[] = [];
  for (const [x, y] of points) {
    const r = addNode(m, x, y);
    m = r.model;
    ids.push(r.id);
  }
  for (const [i, j] of bars) m = addBar(m, ids[i], ids[j]).model;
  return { m, ids };
}
const lines = (m: Model) => new Map(m.members.map((k) => [k.id, memberPolyline(m, k)]));

describe('símbolos de apoio, mola e recalque fora das barras', () => {
  it('viga: símbolos verticais embaixo; horizontais do lado sem barra', () => {
    const { m, ids } = frame(
      [
        [0, 0],
        [6, 0],
      ],
      [[0, 1]],
    );
    const a = supportLayout(m, ids[0], lines(m));
    const b = supportLayout(m, ids[1], lines(m));
    expect(a.vertical).toEqual({ x: 0, y: 1 });
    expect(a.horizontal).toEqual({ x: -1, y: 0 });
    expect(b.horizontal).toEqual({ x: 1, y: 0 });
  });

  it('nó no topo de um pilar: mola vertical vai para cima (a barra está embaixo)', () => {
    const { m, ids } = frame(
      [
        [0, 0],
        [0, 4],
      ],
      [[0, 1]],
    );
    expect(supportLayout(m, ids[1], lines(m)).vertical).toEqual({ x: 0, y: -1 });
  });

  it('engaste: parede oposta à barra (base de pilar embaixo; viga em balanço à esquerda)', () => {
    const col = frame(
      [
        [0, 0],
        [0, 4],
      ],
      [[0, 1]],
    );
    expect(supportLayout(col.m, col.ids[0], lines(col.m)).fixed).toEqual({ x: 0, y: 1 });
    const beam = frame(
      [
        [0, 0],
        [5, 0],
      ],
      [[0, 1]],
    );
    expect(supportLayout(beam.m, beam.ids[0], lines(beam.m)).fixed).toEqual({ x: -1, y: 0 });
  });

  it('mola à rotação no maior vão livre, longe das barras e dos outros símbolos', () => {
    let { m, ids } = frame(
      [
        [0, 0],
        [0, 4],
        [5, 0],
      ],
      [
        [0, 1],
        [0, 2],
      ],
    );
    m = setSupport(m, ids[0], { rx: true, ry: true, rz: false, kz: 2000 });
    const L = supportLayout(m, ids[0], lines(m));
    // barras para cima e para a direita; apoio para baixo e à esquerda: a espiral não cai sobre nenhum
    for (const d of [
      { x: 0, y: -1 },
      { x: 1, y: 0 },
      L.vertical,
    ]) {
      expect(L.spiral.x * d.x + L.spiral.y * d.y).toBeLessThan(0.75);
    }
  });

  it('rotação do símbolo: para baixo 0°, à esquerda 90°, à direita −90°, para cima 180°', () => {
    expect(rotationFromDown({ x: 0, y: 1 })).toBeCloseTo(0, 9);
    expect(rotationFromDown({ x: -1, y: 0 })).toBeCloseTo(90, 9);
    expect(rotationFromDown({ x: 1, y: 0 })).toBeCloseTo(-90, 9);
    expect(Math.abs(rotationFromDown({ x: 0, y: -1 }))).toBeCloseTo(180, 9);
  });
});

describe('molas com barras dos dois lados e formato dos valores', () => {
  it('nó no meio da viga: mola horizontal deslocada para fora da barra (paralela a ela)', async () => {
    const { m, ids } = frame(
      [
        [0, 0],
        [3, 0],
        [6, 0],
      ],
      [
        [0, 1],
        [1, 2],
      ],
    );
    const L = supportLayout(m, ids[1], lines(m));
    expect(L.horizontalShift).not.toBeNull();
    expect(Math.abs(L.horizontalShift!.y)).toBeGreaterThan(10);
    expect(L.verticalShift).toBeNull();
  });

  it('valores de rigidez e recalque: 3 000; 10; 2,5; 0,001', async () => {
    const { formatQuantity } = await import('../src/ui/format');
    expect(formatQuantity(3000)).toBe('3 000');
    expect(formatQuantity(10)).toBe('10');
    expect(formatQuantity(2.5)).toBe('2,5');
    expect(formatQuantity(0.001)).toBe('0,001');
    expect(formatQuantity(20000)).toBe('20 000');
  });
});
