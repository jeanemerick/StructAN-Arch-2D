import { useState, type ReactNode } from 'react';
import type { Member, Model, Node } from '../model/types';
import { isSelected, type Selection, type SelItem, type View } from './state';
import { formatQuantity, formatValue } from './format';

/** Painel aberto no editor quando nada do desenho está selecionado. */
export type Panel = { kind: 'none' } | { kind: 'sections'; id?: string } | { kind: 'influence' };

interface Props {
  model: Model;
  selection: Selection;
  view: View;
  panel: Panel;
  onSelect(item: SelItem, add: boolean): void;
  onPanel(p: Panel): void;
  onView(v: View): void;
}

const VIEWS: { v: View; label: string }[] = [
  { v: 'model', label: 'Modelo' },
  { v: 'reactions', label: 'Reações de apoio' },
  { v: 'N', label: 'Esforço normal N' },
  { v: 'Q', label: 'Esforço cortante Q' },
  { v: 'M', label: 'Momento fletor M' },
  { v: 'deformed', label: 'Configuração deformada' },
];

const SUPPORT_NAME = (n: Node): string => {
  const s = n.support!;
  if (s.rx && s.ry && s.rz) return 'engaste';
  if (s.rx && s.ry) return '2º gênero';
  if (s.ry && !s.rx && !s.rz) return '1º gênero (vertical)';
  if (s.rx && !s.ry && !s.rz) return '1º gênero (horizontal)';
  const parts = [s.rx && 'X', s.ry && 'Y', s.rz && 'giro'].filter(Boolean);
  const springs = [(s.kx ?? 0) > 0 && 'mola X', (s.ky ?? 0) > 0 && 'mola Y', (s.kz ?? 0) > 0 && 'mola à rotação'].filter(Boolean);
  return [...(parts.length ? [`restrito em ${parts.join(', ')}`] : []), ...springs].join(' · ') || 'livre';
};

const BEHAVIOR = { frame: 'pórtico', axial: 'esforço normal', bending: 'inextensível' } as const;

function memberLabel(k: Member): string {
  if (k.kind === 'arc') {
    const shape = k.gen ? `${{ parabola: 'parábola', circular: 'circular', catenary: 'catenária' }[k.gen.shape]}, f = ${formatQuantity(k.gen.rise)} m` : 'equação';
    return `${k.id} · arco (${shape})`;
  }
  return `${k.id} · ${k.ni}→${k.nj} · ${BEHAVIOR[k.behavior]}`;
}

/**
 * Árvore do modelo, no estilo dos programas de elementos finitos: grupos que se abrem (nós,
 * barras, arcos, seções, apoios, rótulas, ações, resultados) e, em cada um, os itens; um clique
 * seleciona o item no desenho e abre o editor dele, logo a seguir na mesma coluna.
 */
export function ModelTree({ model, selection, view, panel, onSelect, onPanel, onView }: Props) {
  const [open, setOpen] = useState<Record<string, boolean>>({ nodes: false, bars: true, arcs: true, sections: false, supports: true, hinges: false, actions: true, results: true, analyses: true });
  const toggle = (k: string) => setOpen((o) => ({ ...o, [k]: !o[k] }));

  const bars = model.members.filter((k) => k.kind === 'bar');
  const arcs = model.members.filter((k) => k.kind === 'arc');
  const supports = model.nodes.filter((n) => n.support);
  const hingeNodes = model.nodes.filter((n) => n.hinge);
  const hingeEnds = model.members.flatMap((k) => [k.hingeI && { k, end: 'início' }, k.hingeJ && { k, end: 'fim' }].filter(Boolean) as { k: Member; end: string }[]);
  const nodal = model.nodes.filter((n) => n.load && (n.load.fx || n.load.fy || n.load.mz));
  const dist = model.members.filter((k) => k.loads.some((q) => q.qi || q.qj));
  const thermal = model.members.filter((k) => k.thermal);
  const settle = model.nodes.filter((n) => n.support && ((n.support.rx && n.support.dx) || (n.support.ry && n.support.dy) || (n.support.rz && n.support.dz)));

  const item = (key: string, label: ReactNode, active: boolean, onClick: (e: React.MouseEvent) => void, testid?: string) => (
    <li key={key}>
      <button className={`tree-item${active ? ' active' : ''}`} onClick={onClick} data-testid={testid}>
        {label}
      </button>
    </li>
  );
  const nodeItem = (n: Node, label: string, prefix: string) =>
    item(`${prefix}-${n.id}`, label, isSelected(selection, 'node', n.id), (e) => onSelect({ kind: 'node', id: n.id }, e.shiftKey), `tree-${prefix}-${n.id}`);
  const memberItem = (k: Member, label: string, prefix: string) =>
    item(`${prefix}-${k.id}`, label, isSelected(selection, 'member', k.id), (e) => onSelect({ kind: 'member', id: k.id }, e.shiftKey), `tree-${prefix}-${k.id}`);

  const group = (key: string, title: string, count: number | null, children: ReactNode, onTitle?: () => void) => (
    <li className="tree-group" key={key}>
      <div className="tree-head">
        <button className="tree-caret" aria-expanded={!!open[key]} aria-label={open[key] ? `Recolher ${title}` : `Abrir ${title}`} onClick={() => toggle(key)} data-testid={`tree-toggle-${key}`}>
          {open[key] ? '▾' : '▸'}
        </button>
        <button className="tree-title" onClick={onTitle ?? (() => toggle(key))} data-testid={`tree-group-${key}`}>
          {title}
          {count !== null && <span className="tree-count">{count}</span>}
        </button>
      </div>
      {open[key] && <ul>{children}</ul>}
    </li>
  );

  const fmtLoad = (n: Node) => {
    const l = n.load!;
    return [l.fx && `Fx = ${formatValue(l.fx)} kN`, l.fy && `Fy = ${formatValue(l.fy)} kN`, l.mz && `Mz = ${formatValue(l.mz)} kN·m`].filter(Boolean).join(', ');
  };

  return (
    <nav className="tree" aria-label="Árvore do modelo" data-testid="model-tree">
      <ul>
        {group('nodes', 'Nós', model.nodes.length, model.nodes.map((n) => nodeItem(n, `${n.id} · (${formatQuantity(n.x)}; ${formatQuantity(n.y)})`, 'node')))}
        {group('bars', 'Barras', bars.length, bars.map((k) => memberItem(k, memberLabel(k), 'bar')))}
        {group('arcs', 'Arcos', arcs.length, arcs.map((k) => memberItem(k, memberLabel(k), 'arc')))}
        {group(
          'sections',
          'Seções',
          model.sections.length,
          model.sections.map((s) => item(`sec-${s.id}`, s.name, panel.kind === 'sections' && panel.id === s.id, () => onPanel({ kind: 'sections', id: s.id }), `tree-section-${s.id}`)),
          () => {
            setOpen((o) => ({ ...o, sections: true }));
            onPanel({ kind: 'sections' });
          },
        )}
        {group('supports', 'Apoios', supports.length, supports.map((n) => nodeItem(n, `${n.id} · ${SUPPORT_NAME(n)}`, 'support')))}
        {group('hinges', 'Rótulas', hingeNodes.length + hingeEnds.length, [
          ...hingeNodes.map((n) => nodeItem(n, `${n.id} · rótula no nó`, 'hinge')),
          ...hingeEnds.map(({ k, end }) => memberItem(k, `${k.id} · extremidade (${end})`, `hinge-${end}`)),
        ])}
        {group(
          'actions',
          'Ações',
          nodal.length + dist.length + thermal.length + settle.length,
          <>
            {nodal.map((n) => nodeItem(n, `${n.id} · ${fmtLoad(n)}`, 'nodal'))}
            {dist.map((k) => memberItem(k, `${k.id} · ${k.loads.length === 1 ? 'carga distribuída' : `${k.loads.length} cargas distribuídas`}`, 'dist'))}
            {thermal.map((k) => memberItem(k, `${k.id} · temperatura ${formatQuantity(k.thermal!.tExt)} / ${formatQuantity(k.thermal!.tInt)} °C`, 'thermal'))}
            {settle.map((n) => nodeItem(n, `${n.id} · recalque`, 'settle'))}
          </>,
        )}
        {group(
          'results',
          'Resultados',
          null,
          VIEWS.map(({ v, label }) => item(`view-${v}`, label, view === v, () => onView(v), `tree-view-${v}`)),
        )}
        {group('analyses', 'Análises', null, item('li', 'Linhas de influência e trem-tipo', panel.kind === 'influence', () => onPanel({ kind: 'influence' }), 'tree-influence'))}
      </ul>
    </nav>
  );
}
