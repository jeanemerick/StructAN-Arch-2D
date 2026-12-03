/**
 * Arco funicular (linha de pressões): a geometria em que o arco, sob as cargas dadas, fica só
 * com esforço normal (M = 0 em toda parte).
 *
 * Para cargas verticais, o arco de nascenças A e B tem y(x) = corda(x) + M₀(x)/H, em que M₀ é o
 * momento da viga biapoiada de vão L = xB − xA sob as mesmas cargas (por metro de projeção) e H é
 * o empuxo, tirado da altura do arco f no meio do vão: H = M₀(xm)/f.
 * - carga por projeção (linear de qi a qj) e forças concentradas: solução fechada, com quebras
 *   nos pontos de força;
 * - peso próprio por comprimento g: a carga por projeção depende da forma (g·√(1 + y′²)), então
 *   a geometria é obtida por iteração (como na catenária) e guardada como curva tabelada suave.
 */

export interface FunicularLoads {
  /** Carga vertical por metro de projeção, no sentido da gravidade, no início (A) e no fim (B) do vão (kN/m). */
  qi: number;
  qj: number;
  /** Peso próprio por metro de comprimento do arco, no sentido da gravidade (kN/m). */
  g: number;
  /** Forças concentradas verticais, no sentido da gravidade (kN), na abscissa x (m). */
  points: { x: number; P: number }[];
}

export interface FunicularResult {
  expr: string;
  xi: number;
  xj: number;
  /** Empuxo (kN). */
  H: number;
  /** Abscissas das forças concentradas dentro do vão (para dividir o arco nelas). */
  pointXs: number[];
}

const n = (v: number) => String(Number(v.toPrecision(15)));
const sg = (v: number) => (v < 0 ? `-${n(-v)}` : `+${n(v)}`);

/**
 * Geometria funicular entre os pontos A e B (o da esquerda vira o inicial), com altura `rise`
 * medida na vertical a partir da corda, no meio do vão. Lança Error com mensagem em pt-BR.
 */
export function funicularArch(A: { x: number; y: number }, B: { x: number; y: number }, rise: number, loads: FunicularLoads): FunicularResult {
  const [P, Q] = A.x <= B.x ? [A, B] : [B, A];
  // qi e qj valem em A e em B; o cálculo corre da esquerda para a direita
  if (A.x > B.x) loads = { ...loads, qi: loads.qj, qj: loads.qi };
  const L = Q.x - P.x;
  if (!(L > 1e-9)) throw new Error('As nascenças precisam ter abscissas diferentes');
  if (!(rise > 0)) throw new Error('A altura do arco deve ser positiva');
  for (const v of [loads.qi, loads.qj, loads.g]) if (!Number.isFinite(v) || v < 0) throw new Error('As cargas do arco funicular atuam no sentido da gravidade: informe valores positivos ou zero');
  const pts = loads.points.filter((p) => Number.isFinite(p.P) && p.P !== 0);
  for (const p of pts) {
    if (!(p.x > P.x && p.x < Q.x)) throw new Error(`A força concentrada em x = ${n(p.x)} m está fora do vão`);
    if (p.P < 0) throw new Error('As forças concentradas do arco funicular atuam no sentido da gravidade: informe valores positivos');
  }
  if (loads.qi + loads.qj + loads.g === 0 && pts.length === 0) throw new Error('Informe ao menos uma carga para gerar a linha de pressões');
  const slope = (Q.y - P.y) / L;
  const xm = P.x + L / 2;

  if (loads.g === 0) {
    // solução fechada: M₀(u), u = x − xA
    const { qi, qj } = loads;
    const RA = (L * (2 * qi + qj)) / 6 + pts.reduce((s, p) => s + (p.P * (Q.x - p.x)) / L, 0);
    const M0 = (x: number) => {
      const u = x - P.x;
      let m = RA * u - (qi * u * u) / 2 - ((qj - qi) * u ** 3) / (6 * L);
      for (const p of pts) if (x > p.x) m -= p.P * (x - p.x);
      return m;
    };
    const H = M0(xm) / rise;
    if (!(H > 0)) throw new Error('Com essas cargas não há arco comprimido com essa altura');
    const u = P.x === 0 ? 'x' : P.x > 0 ? `(x-${n(P.x)})` : `(x+${n(-P.x)})`;
    let m0 = `${n(RA)}*${u}`;
    if (qi) m0 += `${sg(-qi / 2)}*${u}^2`;
    if (qj !== qi) m0 += `${sg(-(qj - qi) / (6 * L))}*${u}^3`;
    for (const p of pts) {
      const v = `(x${sg(-p.x)})`;
      m0 += `${sg(-p.P / 2)}*(${v}+abs(${v}))`;
    }
    const expr = `${n(P.y)}${sg(slope)}*${u}+(${m0})/${n(H)}`;
    return { expr, xi: P.x, xj: Q.x, H, pointXs: pts.map((p) => p.x).sort((a, b) => a - b) };
  }

  // com peso próprio: iteração sobre a carga por projeção w(x) = q(x) + g·√(1 + y′²)
  const N = 800;
  const xs = Array.from({ length: N + 1 }, (_, i) => P.x + (L * i) / N);
  let z = xs.map(() => 0);
  let H = 0;
  const qAt = (x: number) => loads.qi + ((loads.qj - loads.qi) * (x - P.x)) / L;
  for (let it = 0; it < 200; it++) {
    const w = xs.map((x, i) => {
      const i0 = Math.max(0, i - 1);
      const i1 = Math.min(N, i + 1);
      const dz = (z[i1] - z[i0]) / (xs[i1] - xs[i0]);
      return qAt(x) + loads.g * Math.hypot(1, slope + dz);
    });
    // M₀ pela integração do cortante (trapézios) e da força concentrada
    const RA = (() => {
      let s = 0;
      for (let i = 0; i < N; i++) {
        const h = xs[i + 1] - xs[i];
        s += ((w[i] * (Q.x - xs[i]) + w[i + 1] * (Q.x - xs[i + 1])) / 2) * h;
      }
      return (s + pts.reduce((acc, p) => acc + p.P * (Q.x - p.x), 0)) / L;
    })();
    const M = new Array<number>(N + 1).fill(0);
    let V = RA;
    for (let i = 0; i < N; i++) {
      const h = xs[i + 1] - xs[i];
      let Vn = V - ((w[i] + w[i + 1]) / 2) * h;
      let dM = ((V + Vn) / 2) * h;
      for (const p of pts) {
        if (p.x > xs[i] && p.x <= xs[i + 1]) {
          // força concentrada dentro do intervalo: o cortante salta em p.x
          const a = p.x - xs[i];
          dM -= p.P * (h - a);
          Vn -= p.P;
        }
      }
      M[i + 1] = M[i] + dM;
      V = Vn;
    }
    const Mm = M[N / 2];
    H = Mm / rise;
    if (!(H > 0)) throw new Error('Com essas cargas não há arco comprimido com essa altura');
    const zn = M.map((v) => v / H);
    const diff = Math.max(...zn.map((v, i) => Math.abs(v - z[i])));
    z = zn;
    if (diff < 1e-12 * Math.max(1, rise)) break;
  }
  // curva tabelada (spline) por pontos da solução, incluindo os pontos de força
  const step = 8;
  const keep = new Set<number>();
  for (let i = 0; i <= N; i += step) keep.add(i);
  keep.add(N);
  for (const p of pts) keep.add(Math.round(((p.x - P.x) / L) * N));
  const idx = [...keep].sort((a, b) => a - b);
  const data = idx.map((i) => `${n(Number(xs[i].toPrecision(12)))} ${n(Number((P.y + slope * (xs[i] - P.x) + z[i]).toPrecision(12)))}`).join('; ');
  return { expr: `tabela(x; ${data})`, xi: P.x, xj: Q.x, H, pointXs: pts.map((p) => p.x).sort((a, b) => a - b) };
}
