import { useEffect, useState, type Dispatch } from 'react';
import type { Arc, Behavior, DistLoad, Member, Model, Thermal } from '../../model/types';
import { deleteMember, regenerateArc, splitMember, updateArc, updateArcSegments, updateMember } from '../../model/ops';
import type { Action } from '../state';
import { Check, Field, FormScope, Heading, Info, NumField } from '../widgets';
import { formatValue } from '../format';
import { memberPolyline } from '../geometry';
import { ArcEditFields, type ArcEditDraft } from './ArcForm';

const DIR_LABEL: Record<DistLoad['dir'], string> = {
  globalY: 'Vertical (Y global)',
  globalX: 'Horizontal (X global)',
  localY: 'Normal ao eixo (y local)',
  localX: 'Tangente ao eixo (x local)',
};

const BEHAVIOR_LABEL: Record<Behavior, string> = {
  frame: 'Pórtico (EA e EI)',
  axial: 'Treliça (só esforço normal)',
  bending: 'Inextensível (só flexão)',
};

const BEHAVIOR_HELP: Record<Behavior, string> = {
  frame: 'Elemento de pórtico plano: rigidez axial EA e à flexão EI.',
  axial: 'Elemento de treliça (tirante ou escora): só rigidez axial EA. É sempre birrotulado e não transmite momento fletor às outras barras.',
  bending: 'Elemento inextensível: só rigidez à flexão EI; o comprimento não muda (deformação axial desprezada).',
};

function memberLength(m: Model, k: Member): number {
  const pts = memberPolyline(m, k);
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  return L;
}

function ArcEditor({ arc, model, dispatch }: { arc: Arc; model: Model; dispatch: Dispatch<Action> }) {
  const ni = model.nodes.find((n) => n.id === arc.ni)!;
  const nj = model.nodes.find((n) => n.id === arc.nj)!;
  const fromArc = (): ArcEditDraft => ({ shape: arc.gen?.shape ?? 'parabola', rise: arc.gen?.rise ?? 1, expr: arc.expr, xi: ni.x, xj: nj.x, nSeg: arc.nSeg });
  const [draft, setDraft] = useState<ArcEditDraft>(fromArc);
  const [forceFree, setForceFree] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    setDraft(fromArc());
    setForceFree(false);
    setError(null);
  }, [arc.id, arc.expr, arc.nSeg, arc.gen?.shape, arc.gen?.rise, ni.x, nj.x]); // eslint-disable-line react-hooks/exhaustive-deps
  const generated = !!arc.gen && !forceFree;
  const submit = () => {
    let r: Model | { error: string };
    if (generated) {
      r = regenerateArc(model, arc.gen!, { shape: draft.shape, rise: draft.rise });
      if (!('error' in r)) r = updateArcSegments(r, arc.id, draft.nSeg);
    } else {
      r = updateArc(model, arc.id, { expr: draft.expr, nSeg: draft.nSeg, xi: draft.xi, xj: draft.xj });
    }
    if ('error' in r) {
      setError(r.error);
      return;
    }
    setError(null);
    const next = r;
    dispatch({ type: 'apply', fn: () => next });
  };
  return (
    <ArcEditFields
      draft={draft}
      setDraft={(d) => {
        setError(null);
        setDraft(d);
      }}
      generated={generated}
      error={error}
      onSubmit={submit}
      onReset={() => {
        setDraft(fromArc());
        setError(null);
      }}
      onFree={() => setForceFree(true)}
    />
  );
}

function LoadRow({ q, onChange, onRemove, i }: { q: DistLoad; onChange(q: DistLoad): void; onRemove(): void; i: number }) {
  const global = q.dir === 'globalX' || q.dir === 'globalY';
  return (
    <div className="card" data-testid={`dist-load-${i}`}>
      <div className="card-head">
        <select className="sel" id={`dist-dir-${i}`} value={q.dir} onChange={(e) => onChange({ ...q, dir: e.target.value as DistLoad['dir'] })}>
          {(Object.keys(DIR_LABEL) as DistLoad['dir'][]).map((d) => (
            <option key={d} value={d}>
              {DIR_LABEL[d]}
            </option>
          ))}
        </select>
        <button className="btn danger" title="Remover carga" onClick={onRemove}>
          ✕
        </button>
      </div>
      {global && (
        <div className="chips" style={{ marginBottom: 6 }}>
          <button className={`chip${q.ref === 'length' ? ' active' : ''}`} onClick={() => onChange({ ...q, ref: 'length' })}>
            por comprimento
          </button>
          <button className={`chip${q.ref === 'projection' ? ' active' : ''}`} onClick={() => onChange({ ...q, ref: 'projection' })}>
            por projeção
          </button>
        </div>
      )}
      <div className="grid2">
        <Field label="Início">
          <NumField value={q.qi} unit="kN/m" testid={`dist-qi-${i}`} onCommit={(qi) => onChange({ ...q, qi, qj: q.qi === q.qj ? qi : q.qj })} />
        </Field>
        <Field label="Fim">
          <NumField value={q.qj} unit="kN/m" testid={`dist-qj-${i}`} onCommit={(qj) => onChange({ ...q, qj })} />
        </Field>
      </div>
    </div>
  );
}

export function MemberPanel({ member, model, dispatch }: { member: Member; model: Model; dispatch: Dispatch<Action> }) {
  const apply = (fn: (m: Model) => Model) => dispatch({ type: 'apply', fn });
  const ni = model.nodes.find((n) => n.id === member.ni);
  const nj = model.nodes.find((n) => n.id === member.nj);
  const [splitAt, setSplitAt] = useState<number>(0.5);
  const isArc = member.kind === 'arc';
  useEffect(() => {
    if (ni && nj) setSplitAt(isArc ? (ni.x + nj.x) / 2 : 0.5);
  }, [member.id, ni?.x, nj?.x, isArc]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!ni || !nj) return null;

  const setLoads = (loads: DistLoad[]) => apply((m) => updateMember(m, member.id, { loads }));
  const doSplit = () => {
    try {
      const r = splitMember(model, member.id, splitAt);
      dispatch({ type: 'apply', fn: () => r.model, select: { kind: 'node', id: r.nodeId } });
    } catch {
      /* posição inválida: o botão já fica desativado */
    }
  };
  const setThermal = (p: Partial<Thermal>) => {
    const next = { tExt: member.thermal?.tExt ?? 0, tInt: member.thermal?.tInt ?? 0, ...p };
    apply((m) => updateMember(m, member.id, { thermal: next.tExt === 0 && next.tInt === 0 ? undefined : next }));
  };
  const splitValid = isArc ? splitAt > ni.x && splitAt < nj.x : splitAt > 0 && splitAt < 1;

  return (
    <div data-testid="member-panel">
      <Heading level={3} info={`Nó ${member.ni} → nó ${member.nj} (eixo local x do nó inicial para o final). Comprimento ${formatValue(memberLength(model, member))} m.`}>
        {isArc ? 'Arco' : 'Barra'} {member.id}
      </Heading>

      <div className="row">
        <span className="lbl">Seção transversal</span>
        <select className="sel" id="member-section" value={member.sectionId} data-testid="member-section" onChange={(e) => apply((m) => updateMember(m, member.id, { sectionId: e.target.value }))}>
          {model.sections.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div className="row">
        <span className="lbl">
          Comportamento
          <Info text={BEHAVIOR_HELP[member.behavior]} />
        </span>
        <select
          className="sel"
          id="member-behavior"
          data-testid="member-behavior"
          value={member.behavior}
          onChange={(e) => apply((m) => updateMember(m, member.id, { behavior: e.target.value as Behavior }))}
        >
          {(Object.keys(BEHAVIOR_LABEL) as Behavior[])
            .filter((b) => !isArc || b !== 'axial')
            .map((b) => (
              <option key={b} value={b}>
                {BEHAVIOR_LABEL[b]}
              </option>
            ))}
        </select>
      </div>
      <div className="row">
        <span className="lbl">
          Rótulas
          <Info text="Rótula na extremidade: só esta barra fica rotulada; as demais continuam ligadas rigidamente ao nó. Para rotular todas as barras de um nó, marque Rótula no nó, no editor do nó." />
        </span>
        {member.behavior === 'axial' ? (
          <span className="help">nas duas extremidades (treliça)</span>
        ) : (
          <>
            <Check
              checked={member.hingeI || !!ni.hinge}
              disabled={!!ni.hinge}
              title={ni.hinge ? `A rótula vem do nó ${ni.id}` : undefined}
              testid="hinge-i"
              onChange={(v) => apply((m) => updateMember(m, member.id, { hingeI: v }))}
            >
              no início{ni.hinge ? ' (do nó)' : ''}
            </Check>
            <Check
              checked={member.hingeJ || !!nj.hinge}
              disabled={!!nj.hinge}
              title={nj.hinge ? `A rótula vem do nó ${nj.id}` : undefined}
              testid="hinge-j"
              onChange={(v) => apply((m) => updateMember(m, member.id, { hingeJ: v }))}
            >
              no fim{nj.hinge ? ' (do nó)' : ''}
            </Check>
          </>
        )}
      </div>

      {member.kind === 'arc' && (
        <>
          <h4>Geometria do arco</h4>
          <ArcEditor arc={member} model={model} dispatch={dispatch} />
        </>
      )}

      <Heading info="Intensidade no início e no fim (variação linear; nos arcos, linear em x). Valores negativos: sentido −Y (gravidade), sentido −X, ou para dentro da curva (y local negativo). Por comprimento: por metro de barra; por projeção: por metro de projeção horizontal (carga vertical) ou vertical (carga horizontal).">
        Cargas distribuídas
      </Heading>
      {member.loads.map((q, i) => (
        <LoadRow
          key={i}
          i={i}
          q={q}
          onChange={(nq) => setLoads(member.loads.map((l, j) => (j === i ? nq : l)))}
          onRemove={() => setLoads(member.loads.filter((_, j) => j !== i))}
        />
      ))}
      <button
        className="btn outline"
        data-testid="add-dist-load"
        onClick={() => setLoads([...member.loads, { dir: 'globalY', ref: isArc ? 'projection' : 'length', qi: -10, qj: -10 }])}
      >
        + Adicionar carga distribuída
      </button>

      <Heading
        info={`Variação em relação à temperatura de referência. Face externa: lado +y local (${isArc ? 'extradorso do arco' : 'topo da barra desenhada da esquerda para a direita'}); face interna: lado −y. Parte uniforme = média das duas; gradiente = (interna − externa)/h.`}
      >
        Variação de temperatura
      </Heading>
      <div className="grid2">
        <Field label="Face externa (+y)">
          <NumField value={member.thermal?.tExt ?? 0} unit="°C" testid="temp-ext" onCommit={(tExt) => setThermal({ tExt })} />
        </Field>
        <Field label="Face interna (−y)">
          <NumField value={member.thermal?.tInt ?? 0} unit="°C" testid="temp-int" onCommit={(tInt) => setThermal({ tInt })} />
        </Field>
      </div>

      <Heading info={isArc ? 'Divide o arco num nó na abscissa x (m). Enter aplica.' : 'Divide a barra num nó na fração do comprimento (0 a 1, a partir do nó inicial). Enter aplica.'}>Inserir nó</Heading>
      <FormScope onSubmit={() => splitValid && doSplit()} testid="split-form">
        <div className="row">
          <span className="lbl">{isArc ? 'na abscissa x' : 'na fração (0–1)'}</span>
          <NumField value={splitAt} unit={isArc ? 'm' : undefined} testid="split-at" onCommit={setSplitAt} />
          <button className="btn outline" disabled={!splitValid} data-testid="split-member" onClick={doSplit}>
            Inserir
          </button>
        </div>
      </FormScope>

      <div className="row" style={{ marginTop: 16 }}>
        <button className="btn outline danger" onClick={() => apply((m) => deleteMember(m, member.id))}>
          Excluir {isArc ? 'arco' : 'barra'}
        </button>
      </div>
    </div>
  );
}
