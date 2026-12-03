import type { ReactNode } from 'react';
import type { Support } from '../model/types';
import type { Pt } from './geometry';
import { formatQuantity } from './format';

/** Seta de (x1, y1) até a ponta (x2, y2), em pixels. */
export function Arrow({
  x1,
  y1,
  x2,
  y2,
  color,
  width = 1.6,
  head = 7,
}: {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  width?: number;
  head?: number;
}) {
  const L = Math.hypot(x2 - x1, y2 - y1);
  if (L < 1e-6) return null;
  const ux = (x2 - x1) / L;
  const uy = (y2 - y1) / L;
  const bx = x2 - ux * head;
  const by = y2 - uy * head;
  const px = -uy * head * 0.45;
  const py = ux * head * 0.45;
  return (
    <g>
      <line x1={x1} y1={y1} x2={bx} y2={by} stroke={color} strokeWidth={width} />
      <polygon points={`${x2},${y2} ${bx + px},${by + py} ${bx - px},${by - py}`} fill={color} />
    </g>
  );
}

/** Momento: arco circular em torno do ponto, anti-horário quando ccw. */
export function MomentArrow({ p, ccw, color, r = 17 }: { p: Pt; ccw: boolean; color: string; r?: number }) {
  // na tela o eixo y é invertido: anti-horário visual = sweep 0
  const a0 = (-40 * Math.PI) / 180;
  const a1 = (220 * Math.PI) / 180;
  const start = { x: p.x + r * Math.cos(a0), y: p.y - r * Math.sin(a0) };
  const end = { x: p.x + r * Math.cos(a1), y: p.y - r * Math.sin(a1) };
  const [from, to] = ccw ? [start, end] : [end, start];
  const sweep = ccw ? 0 : 1;
  // tangente na ponta
  const ang = ccw ? a1 : a0;
  const tx = ccw ? -Math.sin(ang) : Math.sin(ang);
  const ty = ccw ? -Math.cos(ang) : Math.cos(ang);
  const h = 7;
  const bx = to.x - tx * h;
  const by = to.y - ty * h;
  return (
    <g>
      <path d={`M ${from.x} ${from.y} A ${r} ${r} 0 1 ${sweep} ${to.x} ${to.y}`} fill="none" stroke={color} strokeWidth={1.6} />
      <polygon
        points={`${to.x},${to.y} ${bx - ty * h * 0.45},${by + tx * h * 0.45} ${bx + ty * h * 0.45},${by - tx * h * 0.45}`}
        fill={color}
      />
    </g>
  );
}

export function Label({
  x,
  y,
  children,
  color = 'var(--ink)',
  anchor = 'middle',
  weight,
  size,
  halo,
  testid,
}: {
  x: number;
  y: number;
  children: ReactNode;
  color?: string;
  anchor?: 'start' | 'middle' | 'end';
  weight?: number;
  size?: number;
  /** Contorno da cor do fundo, para o texto ficar legível sobre o diagrama. */
  halo?: boolean;
  testid?: string;
}) {
  return (
    <text
      x={x}
      y={y}
      className="svg-label"
      fill={color}
      textAnchor={anchor}
      dominantBaseline="middle"
      fontWeight={weight}
      fontSize={size}
      stroke={halo ? 'var(--canvas)' : undefined}
      strokeWidth={halo ? 3 : undefined}
      paintOrder={halo ? 'stroke' : undefined}
      strokeLinejoin={halo ? 'round' : undefined}
      data-testid={testid}
    >
      {children}
    </text>
  );
}

function Hatch({ x1, y1, x2, y2, dx, dy, color }: { x1: number; y1: number; x2: number; y2: number; dx: number; dy: number; color: string }) {
  const n = 5;
  const lines = [];
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x2 - x1) * i) / n;
    const y = y1 + ((y2 - y1) * i) / n;
    lines.push(<line key={i} x1={x} y1={y} x2={x + dx} y2={y + dy} stroke={color} strokeWidth={1} />);
  }
  return <g>{lines}</g>;
}

function Spring({ from, dir, color }: { from: Pt; dir: Pt; color: string }) {
  const L = 26;
  const n = 6;
  const px = -dir.y;
  const py = dir.x;
  const pts: string[] = [`${from.x},${from.y}`];
  for (let i = 1; i < n; i++) {
    const t = (L * i) / n;
    const s = i % 2 ? 5 : -5;
    pts.push(`${from.x + dir.x * t + px * s},${from.y + dir.y * t + py * s}`);
  }
  const end = { x: from.x + dir.x * L, y: from.y + dir.y * L };
  pts.push(`${end.x},${end.y}`);
  return (
    <g data-symbol="mola">
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.4} />
      <line x1={end.x - px * 9} y1={end.y - py * 9} x2={end.x + px * 9} y2={end.y + py * 9} stroke={color} strokeWidth={1.6} />
      <Hatch x1={end.x - px * 9} y1={end.y - py * 9} x2={end.x + px * 9} y2={end.y + py * 9} dx={dir.x * 5 - px * 4} dy={dir.y * 5 - py * 4} color={color} />
    </g>
  );
}

/**
 * Mola à rotação: espiral ligada ao nó, com a ponta externa presa ao terreno (traço com hachura),
 * desenhada na direção `dir`, fora das barras.
 */
export function SpiralSpring({ from, dir, color }: { from: Pt; dir: Pt; color: string }) {
  const c = { x: from.x + dir.x * 14, y: from.y + dir.y * 14 };
  const turns = 2.25;
  const r0 = 1.2;
  const r1 = 7.5;
  const end = Math.atan2(dir.y, dir.x);
  const start = end - turns * 2 * Math.PI;
  const pts: string[] = [];
  const N = 90;
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = start + (end - start) * t;
    const r = r0 + (r1 - r0) * t;
    pts.push(`${c.x + r * Math.cos(a)},${c.y + r * Math.sin(a)}`);
  }
  const tip = { x: c.x + dir.x * r1, y: c.y + dir.y * r1 };
  const g = { x: c.x + dir.x * 15, y: c.y + dir.y * 15 };
  const px = -dir.y;
  const py = dir.x;
  return (
    <g data-symbol="mola-rotacao">
      <line x1={from.x} y1={from.y} x2={c.x} y2={c.y} stroke={color} strokeWidth={1.4} />
      <polyline points={pts.join(' ')} fill="none" stroke={color} strokeWidth={1.4} />
      <line x1={tip.x} y1={tip.y} x2={g.x} y2={g.y} stroke={color} strokeWidth={1.4} />
      <line x1={g.x - px * 7} y1={g.y - py * 7} x2={g.x + px * 7} y2={g.y + py * 7} stroke={color} strokeWidth={1.6} />
      <Hatch x1={g.x - px * 7} y1={g.y - py * 7} x2={g.x + px * 7} y2={g.y + py * 7} dx={dir.x * 5 - px * 4} dy={dir.y * 5 - py * 4} color={color} />
    </g>
  );
}

/** Direções de desenho dos símbolos de um nó (ver supportLayout.ts). */
export interface GlyphLayout {
  vertical: Pt;
  horizontal: Pt;
  fixed: Pt;
  spiral: Pt;
  verticalShift?: Pt | null;
  horizontalShift?: Pt | null;
}

const DEFAULT_LAYOUT: GlyphLayout = { vertical: { x: 0, y: 1 }, horizontal: { x: -1, y: 0 }, fixed: { x: 0, y: 1 }, spiral: { x: Math.SQRT1_2, y: -Math.SQRT1_2 } };

/** Ângulo (graus, horário na tela) que leva a direção descendente da tela até d. */
const rot = (d: Pt) => (Math.atan2(-d.x, d.y) * 180) / Math.PI;

/**
 * Símbolo de apoio na posição p (pixels), sempre fora das barras: apoios de 1º e 2º gênero com o
 * triângulo do lado livre, engaste com a parede oposta às barras, molas (com o valor da rigidez)
 * para fora das barras e mola à rotação em espiral.
 */
export function SupportGlyph({ p, s, color = 'var(--member)', layout = DEFAULT_LAYOUT, showValues = true }: { p: Pt; s: Support; color?: string; layout?: GlyphLayout; showValues?: boolean }) {
  const { x, y } = p;
  const parts: ReactNode[] = [];
  /** Triângulo (com roletes no 1º gênero) desenhado na direção descendente da tela e girado para a direção d. */
  const tri = (key: string, d: Pt, rollers: boolean) => {
    const base = rollers ? y + 24 : y + 19;
    parts.push(
      <g key={key} transform={`rotate(${rot(d)} ${x} ${y})`} data-symbol={rollers ? 'apoio-1' : 'apoio-2'}>
        <polygon points={`${x},${y + 3} ${x - 10},${y + 19} ${x + 10},${y + 19}`} fill="var(--glyph-fill)" stroke={color} strokeWidth={1.5} />
        {rollers && <line x1={x - 13} y1={y + 22} x2={x + 13} y2={y + 22} stroke={color} strokeWidth={1.5} />}
        <line x1={x - 14} y1={base} x2={x + 14} y2={base} stroke={color} strokeWidth={1.5} />
        <Hatch x1={x - 14} y1={base} x2={x + 14} y2={base} dx={-5} dy={6} color={color} />
      </g>,
    );
  };
  const label = (key: string, at: Pt, text: string, anchor: 'start' | 'end' | 'middle' = 'start') =>
    showValues &&
    parts.push(
      <Label key={key} x={at.x} y={at.y} color="var(--muted)" anchor={anchor} size={10.5} halo>
        {text}
      </Label>,
    );
  if (s.rx && s.ry && s.rz) {
    parts.push(
      <g key="f" transform={`rotate(${rot(layout.fixed)} ${x} ${y})`} data-symbol="engaste">
        <line x1={x - 16} y1={y} x2={x + 16} y2={y} stroke={color} strokeWidth={2.4} />
        <Hatch x1={x - 16} y1={y} x2={x + 16} y2={y} dx={-6} dy={8} color={color} />
      </g>,
    );
  } else if (s.rz) {
    // engaste deslizante
    parts.push(<rect key="q" x={x - 7} y={y - 7} width={14} height={14} fill="none" stroke={color} strokeWidth={1.5} />);
    if (s.ry) {
      parts.push(<line key="b" x1={x - 14} y1={y + 12} x2={x + 14} y2={y + 12} stroke={color} strokeWidth={1.5} />);
      parts.push(<Hatch key="h" x1={x - 14} y1={y + 12} x2={x + 14} y2={y + 12} dx={-5} dy={6} color={color} />);
    }
    if (s.rx) {
      parts.push(<line key="bx" x1={x - 12} y1={y - 14} x2={x - 12} y2={y + 14} stroke={color} strokeWidth={1.5} />);
      parts.push(<Hatch key="hx" x1={x - 12} y1={y - 14} x2={x - 12} y2={y + 14} dx={-6} dy={5} color={color} />);
    }
  } else if (s.rx && s.ry) tri('t', layout.vertical, false);
  else if (s.ry) tri('t', layout.vertical, true);
  else if (s.rx) tri('t', layout.horizontal, true);
  /** Mola de translação: na direção d a partir do nó, ou paralela e deslocada (shift) quando há barra dos dois lados. */
  const spring = (key: string, d: Pt, shift: Pt | null | undefined) => {
    const from = shift ? { x: x + shift.x, y: y + shift.y } : { x, y };
    if (shift) parts.push(<line key={`${key}-c`} x1={x} y1={y} x2={from.x} y2={from.y} stroke={color} strokeWidth={1.4} />);
    parts.push(<Spring key={key} from={from} dir={d} color={color} />);
    return from;
  };
  if (!s.ry && (s.ky ?? 0) > 0) {
    const d = layout.vertical;
    const f = spring('ky', d, layout.verticalShift);
    const side = layout.verticalShift ? Math.sign(layout.verticalShift.x) || 1 : 1;
    label('kyl', { x: f.x + side * 12, y: f.y + d.y * 16 }, `${formatQuantity(s.ky!)} kN/m`, side > 0 ? 'start' : 'end');
  }
  if (!s.rx && (s.kx ?? 0) > 0) {
    const d = layout.horizontal;
    const f = spring('kx', d, layout.horizontalShift);
    const up = layout.horizontalShift ? Math.sign(layout.horizontalShift.y) || -1 : -1;
    label('kxl', { x: f.x + d.x * 14, y: f.y + up * 13 }, `${formatQuantity(s.kx!)} kN/m`, 'middle');
  }
  if (!s.rz && (s.kz ?? 0) > 0) {
    const d = layout.spiral;
    parts.push(<SpiralSpring key="kz" from={{ x, y }} dir={d} color={color} />);
    const at = { x: x + d.x * 40 + (d.x >= 0 ? 4 : -4), y: y + d.y * 40 + (d.y > 0 ? 12 : -10) };
    label('kzl', at, `${formatQuantity(s.kz!)} kN·m/rad`, d.x >= 0 ? 'start' : 'end');
  }
  return <g>{parts}</g>;
}

/**
 * Recalque (deslocamento imposto) num apoio: seta no sentido do deslocamento, com o valor;
 * giro imposto: seta curva com o valor em rad. Fora das barras e do símbolo do apoio.
 */
export function SettlementGlyph({ p, s, layout = DEFAULT_LAYOUT }: { p: Pt; s: Support; layout?: GlyphLayout }) {
  const color = 'var(--settle)';
  const parts: ReactNode[] = [];
  const { x, y } = p;
  if (s.ry && s.dy) {
    // seta vertical ao lado do símbolo do apoio, do lado livre
    const side = layout.vertical.y >= 0 ? 1 : -1;
    const lx = x + 26;
    const y0 = y + side * 6;
    const y1 = y + side * 40;
    const down = s.dy < 0;
    const [a, b] = down ? [Math.min(y0, y1), Math.max(y0, y1)] : [Math.max(y0, y1), Math.min(y0, y1)];
    parts.push(<Arrow key="dy" x1={lx} y1={a} x2={lx} y2={b} color={color} width={2} />);
    parts.push(
      <Label key="dyl" x={lx + 6} y={(y0 + y1) / 2} anchor="start" color={color} weight={600} halo>
        {`${formatQuantity(Math.abs(s.dy) * 1000)} mm`}
      </Label>,
    );
  }
  if (s.rx && s.dx) {
    const side = layout.vertical.y >= 0 ? 1 : -1;
    const ly = y + side * 46;
    const right = s.dx > 0;
    parts.push(<Arrow key="dx" x1={right ? x - 18 : x + 18} y1={ly} x2={right ? x + 18 : x - 18} y2={ly} color={color} width={2} />);
    parts.push(
      <Label key="dxl" x={x} y={ly + side * 12} color={color} weight={600} halo>
        {`${formatQuantity(Math.abs(s.dx) * 1000)} mm`}
      </Label>,
    );
  }
  if (s.rz && s.dz) {
    parts.push(<MomentArrow key="dz" p={p} ccw={s.dz > 0} color={color} r={30} />);
    parts.push(
      <Label key="dzl" x={x + 34} y={y - 30} anchor="start" color={color} weight={600} halo>
        {`${formatQuantity(Math.abs(s.dz))} rad`}
      </Label>,
    );
  }
  return parts.length ? <g data-testid="settlement">{parts}</g> : null;
}

/** Rótula desenhada sobre a barra, perto do nó (dir: unitário da barra saindo do nó, em pixels). */
/** Rótula na extremidade de uma barra: bolinha vazia na ponta da barra, afastada do nó ao longo dela. */
export function HingeGlyph({ p, dir, color = 'var(--member)', testid }: { p: Pt; dir: Pt; color?: string; testid?: string }) {
  return <circle cx={p.x + dir.x * 9} cy={p.y + dir.y * 9} r={4.2} fill="var(--glyph-fill)" stroke={color} strokeWidth={1.6} data-hinge={testid} />;
}

/**
 * Nó no desenho: bolinha cheia para o nó comum; bolinha vazia (maior) para o nó rotulado, que
 * representa uma rótula única para todas as barras que chegam a ele.
 */
export function NodeGlyph({ p, hinge, highlight, id, kind }: { p: Pt; hinge: boolean; highlight: boolean; id?: string; kind?: string }) {
  if (hinge) {
    return (
      <circle
        cx={p.x}
        cy={p.y}
        r={highlight ? 6.2 : 5.4}
        fill="var(--glyph-fill)"
        stroke={highlight ? 'var(--selected)' : 'var(--member)'}
        strokeWidth={highlight ? 2.4 : 1.8}
        data-node={id}
        data-node-kind={kind ?? 'rotula'}
      />
    );
  }
  return <circle cx={p.x} cy={p.y} r={highlight ? 5 : 3.4} fill={highlight ? 'var(--selected)' : 'var(--member)'} stroke="none" data-node={id} data-node-kind="no" />;
}
