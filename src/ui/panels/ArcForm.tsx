import { useMemo, useState } from 'react';
import type { ArcShape, Section } from '../../model/types';
import { compileArcCurve, NSEG_MAX, NSEG_MIN } from '../../model/curve';
import { arcBetween, equationFrom, parabola, tableSegments, type FnKind, type FnParams } from '../../model/presets';
import { funicularArch, type FunicularLoads } from '../../model/funicular';
import { Check, Field, FormScope, Heading, Info, NumField } from '../widgets';
import { curvePolyline, type Pt } from '../geometry';

/** Modos de criação do arco. */
export type ArcMode = 'nodes' | 'table' | 'free' | 'funicular';

export interface TableRow {
  x: number;
  y: number;
  /** Comprimento do trecho até o ponto seguinte; NaN = não informado (trecho reto). */
  len: number;
}

export interface FunicularDraft extends FunicularLoads {
  applyLoads: boolean;
  pinSupports: boolean;
}

/** Rascunho do arco novo. */
export interface ArcDraft {
  mode: ArcMode;
  pi: Pt | null;
  pj: Pt | null;
  shape: ArcShape;
  rise: number;
  /** Equação livre (natureza "livre"). */
  expr: string;
  xi: number;
  xj: number;
  nSeg: number;
  sectionId: string;
  rows: TableRow[];
  fnKind: FnKind;
  fn: FnParams;
  fun: FunicularDraft;
}

export function defaultDraft(sectionId: string): ArcDraft {
  return {
    mode: 'nodes',
    pi: null,
    pj: null,
    shape: 'parabola',
    rise: 1.5,
    expr: parabola(0, 0, 20, 5),
    xi: 0,
    xj: 20,
    nSeg: 40,
    sectionId,
    rows: [
      { x: 0, y: 0, len: NaN },
      { x: 3, y: 1.5, len: NaN },
      { x: 6, y: 0, len: NaN },
    ],
    fnKind: 'polynomial',
    fn: { coefs: [0, 1, -1 / 6], A: 1.5, k: Math.PI / 6, phi: 0, c: 0, b: 1, a: 10, x0: 3, text: parabola(0, 0, 20, 5) },
    fun: { qi: 10, qj: 10, g: 0, points: [], applyLoads: true, pinSupports: true },
  };
}

export const SHAPE_LABEL: Record<ArcShape, string> = {
  parabola: 'Parábola',
  circular: 'Arco circular',
  catenary: 'Catenária',
};

const MODE_LABEL: Record<ArcMode, string> = {
  nodes: 'Entre dois nós',
  table: 'Tabela de coordenadas',
  free: 'Equação y = f(x)',
  funicular: 'Linha de pressões',
};

const MODE_INFO: Record<ArcMode, string> = {
  nodes: 'Escolha o nó inicial e o final (clique no desenho ou digite as coordenadas), a forma e a altura do arco: a equação é gerada sozinha e o arco fica preso aos dois nós, refeito quando uma nascença se move.',
  table: 'Pontos (x, y) da geometria, em ordem. O comprimento do trecho até o ponto seguinte é opcional: vazio, o trecho é reto (a menor distância entre os pontos); informado e maior que a distância, o trecho vira um arco de circunferência com esse comprimento, curvado para cima. Um clique no desenho acrescenta um ponto.',
  free: 'Escolha a natureza da função e informe os coeficientes; a equação é montada sozinha. Em "Livre", digite y = f(x) com x, pi, e, + − * / ^ e as funções sqrt, sin, cos, tan, asin, acos, atan, sinh, cosh, tanh, exp, ln, log, abs (multiplicação sempre com *).',
  funicular: 'Linha de pressões: o programa gera a geometria em que o arco, sob as cargas informadas, fica só com esforço normal (M = 0). Com carga por projeção e forças concentradas a solução é exata; com peso próprio por comprimento, é obtida por iteração (como a catenária).',
};

export const FN_LABEL: Record<FnKind, string> = {
  polynomial: 'Polinomial de grau n',
  sine: 'Senoidal',
  exponential: 'Exponencial',
  logarithmic: 'Logarítmica',
  cosh: 'Cosseno hiperbólico (catenária)',
  free: 'Livre',
};

const FN_FORM: Record<FnKind, string> = {
  polynomial: 'y = a0 + a1·x + a2·x² + … + an·xⁿ',
  sine: 'y = c + A·sen(k·x + φ)',
  exponential: 'y = c + A·exp(k·x)',
  logarithmic: 'y = c + A·ln(k·x + b)',
  cosh: 'y = c − a·cosh((x − x0)/a)',
  free: 'y = f(x) digitada',
};

const segError = (n: number) => (!Number.isInteger(n) || n < NSEG_MIN || n > NSEG_MAX ? `Segmentos: inteiro entre ${NSEG_MIN} e ${NSEG_MAX}` : null);
const complete = (p: Pt | null): p is Pt => !!p && Number.isFinite(p.x) && Number.isFinite(p.y);

/** Equação montada a partir da natureza escolhida (modo Equação). */
export function draftExpr(d: ArcDraft): string {
  return d.fnKind === 'free' ? d.expr : equationFrom(d.fnKind, d.fn);
}

/** Equação e limites que o rascunho vai gerar, ou a mensagem de erro (null enquanto faltam dados). */
export function draftCurve(d: ArcDraft): { expr: string; xi: number; xj: number } | { error: string } | null {
  const se = segError(d.nSeg);
  if (d.mode === 'free') {
    if (se) return { error: se };
    const expr = draftExpr(d);
    const c = compileArcCurve(expr, d.xi, d.xj);
    return c.ok ? { expr, xi: d.xi, xj: d.xj } : { error: c.error };
  }
  if (d.mode === 'table') return null;
  if (!complete(d.pi) || !complete(d.pj)) return null;
  if (se) return { error: se };
  try {
    return d.mode === 'funicular' ? funicularArch(d.pi, d.pj, d.rise, d.fun) : arcBetween(d.shape, d.pi, d.pj, d.rise);
  } catch (e) {
    return { error: (e as Error).message };
  }
}

/** Trechos da tabela, ou o erro. */
export function draftTable(d: ArcDraft): ReturnType<typeof tableSegments> | { error: string } {
  try {
    return tableSegments(d.rows.map((r) => ({ x: r.x, y: r.y, len: Number.isFinite(r.len) ? r.len : null })));
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export function draftPreview(d: ArcDraft): Pt[] | null {
  if (d.mode === 'table') {
    const t = draftTable(d);
    if ('error' in t) return null;
    const out: Pt[] = [];
    for (const s of t) {
      const pts = s.kind === 'straight' ? [s.P, s.Q] : curvePolyline(s.expr!, s.P.x, s.Q.x, 60) ?? [s.P, s.Q];
      out.push(...(out.length ? pts.slice(1) : pts));
    }
    return out;
  }
  const c = draftCurve(d);
  if (!c || 'error' in c) return null;
  return curvePolyline(c.expr, c.xi, c.xj);
}

/** Próximo ponto que um clique no desenho preenche. */
export function nextPick(d: ArcDraft): 'pi' | 'pj' {
  return complete(d.pi) && !complete(d.pj) ? 'pj' : 'pi';
}

/** Aplica um clique no desenho: nós das nascenças (inicial, depois final) ou novo ponto da tabela. */
export function pickPoint(d: ArcDraft, p: Pt): ArcDraft {
  if (d.mode === 'table') return { ...d, rows: [...d.rows, { x: p.x, y: p.y, len: NaN }] };
  return nextPick(d) === 'pj' ? { ...d, pj: p } : { ...d, pi: p, pj: null };
}

interface Props {
  draft: ArcDraft;
  setDraft(d: ArcDraft): void;
  sections: Section[];
  onSubmit(d: ArcDraft): string | null;
  onCancel(): void;
}

/** Formulário do arco novo. Enter cria; Esc fecha. */
export function NewArcForm({ draft, setDraft, sections, onSubmit, onCancel }: Props) {
  const [submitError, setSubmitError] = useState<string | null>(null);
  const curve = useMemo(() => draftCurve(draft), [draft]);
  const table = useMemo(() => (draft.mode === 'table' ? draftTable(draft) : null), [draft]);
  const error = draft.mode === 'table' ? (table && 'error' in table ? table.error : null) : curve && 'error' in curve ? curve.error : null;
  const ready = draft.mode === 'table' ? !!table && !error : !!curve && !error;
  const set = (p: Partial<ArcDraft>) => {
    setSubmitError(null);
    setDraft({ ...draft, ...p });
  };
  const setFn = (p: Partial<FnParams>) => set({ fn: { ...draft.fn, ...p } });
  const setFun = (p: Partial<FunicularDraft>) => set({ fun: { ...draft.fun, ...p } });
  const submit = () => {
    if (!ready) {
      setSubmitError(error ?? (draft.mode === 'table' ? 'Informe ao menos dois pontos' : 'Escolha o nó inicial e o nó final do arco'));
      return;
    }
    setSubmitError(onSubmit(draft));
  };
  const coord = (which: 'pi' | 'pj', axis: 'x' | 'y') => (v: number) => set({ [which]: { ...(draft[which] ?? { x: NaN, y: NaN }), [axis]: v } });
  const springings = (
    <div className="grid2">
      <Field label="Nó inicial: X">
        <NumField value={draft.pi?.x ?? NaN} unit="m" testid="arc-xi" onCommit={coord('pi', 'x')} />
      </Field>
      <Field label="Y">
        <NumField value={draft.pi?.y ?? NaN} unit="m" testid="arc-yi" onCommit={coord('pi', 'y')} />
      </Field>
      <Field label="Nó final: X">
        <NumField value={draft.pj?.x ?? NaN} unit="m" testid="arc-xj" onCommit={coord('pj', 'x')} />
      </Field>
      <Field label="Y">
        <NumField value={draft.pj?.y ?? NaN} unit="m" testid="arc-yj" onCommit={coord('pj', 'y')} />
      </Field>
    </div>
  );
  const riseField = (
    <Field label="Altura do arco f" info="Medida na vertical, a partir da corda entre os dois nós, no meio do vão.">
      <NumField value={draft.rise} unit="m" testid="arc-rise" valid={(v) => v > 0} onCommit={(rise) => set({ rise })} />
    </Field>
  );
  const rowsSet = (i: number, p: Partial<TableRow>) => set({ rows: draft.rows.map((r, j) => (j === i ? { ...r, ...p } : r)) });

  return (
    <FormScope onSubmit={submit} onCancel={onCancel} testid="arc-form">
      <Heading level={3} info="Enter cria o arco; Esc fecha o formulário.">
        Novo arco
      </Heading>
      <div className="row">
        <span className="lbl">
          Criar por
          <Info text={MODE_INFO[draft.mode]} />
        </span>
        <select className="sel" id="arc-mode" data-testid="arc-mode" value={draft.mode} onChange={(e) => set({ mode: e.target.value as ArcMode })}>
          {(Object.keys(MODE_LABEL) as ArcMode[]).map((m) => (
            <option key={m} value={m}>
              {MODE_LABEL[m]}
            </option>
          ))}
        </select>
      </div>

      {draft.mode === 'nodes' && (
        <>
          {springings}
          <div className="grid2" style={{ marginTop: 6 }}>
            <Field label="Forma">
              <select className="sel" id="arc-shape" data-testid="arc-shape" value={draft.shape} onChange={(e) => set({ shape: e.target.value as ArcShape })}>
                {(Object.keys(SHAPE_LABEL) as ArcShape[]).map((k) => (
                  <option key={k} value={k}>
                    {SHAPE_LABEL[k]}
                  </option>
                ))}
              </select>
            </Field>
            {riseField}
          </div>
        </>
      )}

      {draft.mode === 'table' && (
        <div data-testid="arc-table">
          <table className="coord-table">
            <thead>
              <tr>
                <th>#</th>
                <th>x (m)</th>
                <th>y (m)</th>
                <th>
                  Compr. (m)
                  <Info text="Comprimento do trecho até o ponto seguinte. Vazio: trecho reto (a menor distância entre os pontos)." />
                </th>
                <th />
              </tr>
            </thead>
            <tbody>
              {draft.rows.map((r, i) => (
                <tr key={i}>
                  <td>{i + 1}</td>
                  <td>
                    <NumField value={r.x} testid={`row-x-${i}`} onCommit={(x) => rowsSet(i, { x })} />
                  </td>
                  <td>
                    <NumField value={r.y} testid={`row-y-${i}`} onCommit={(y) => rowsSet(i, { y })} />
                  </td>
                  <td>
                    {i + 1 < draft.rows.length ? (
                      <NumField value={r.len} optional placeholder="reto" testid={`row-len-${i}`} valid={(v) => v > 0} onCommit={(len) => rowsSet(i, { len })} />
                    ) : (
                      <span className="help">—</span>
                    )}
                  </td>
                  <td>
                    <button className="btn danger" title="Remover o ponto" disabled={draft.rows.length <= 2} onClick={() => set({ rows: draft.rows.filter((_, j) => j !== i) })}>
                      ✕
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <button
            className="btn outline"
            data-testid="row-add"
            onClick={() => {
              const last = draft.rows[draft.rows.length - 1];
              set({ rows: [...draft.rows, { x: (last?.x ?? 0) + 1, y: last?.y ?? 0, len: NaN }] });
            }}
          >
            + Ponto
          </button>
        </div>
      )}

      {draft.mode === 'free' && (
        <>
          <Field label="Natureza da função" info={`Forma: ${FN_FORM[draft.fnKind]}`}>
            <select className="sel" id="arc-fn-kind" data-testid="arc-fn-kind" value={draft.fnKind} onChange={(e) => set({ fnKind: e.target.value as FnKind })}>
              {(Object.keys(FN_LABEL) as FnKind[]).map((k) => (
                <option key={k} value={k}>
                  {FN_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <p className="fn-form">{FN_FORM[draft.fnKind]}</p>
          {draft.fnKind === 'polynomial' && (
            <>
              <Field label="Grau n">
                <NumField
                  value={draft.fn.coefs.length - 1}
                  testid="arc-degree"
                  valid={(v) => Number.isInteger(v) && v >= 1 && v <= 8}
                  onCommit={(deg) => setFn({ coefs: Array.from({ length: deg + 1 }, (_, i) => draft.fn.coefs[i] ?? 0) })}
                />
              </Field>
              <div className="grid3" style={{ marginTop: 6 }}>
                {draft.fn.coefs.map((a, i) => (
                  <Field key={i} label={`a${i}`}>
                    <NumField value={a} testid={`arc-coef-${i}`} onCommit={(v) => setFn({ coefs: draft.fn.coefs.map((c, j) => (j === i ? v : c)) })} />
                  </Field>
                ))}
              </div>
            </>
          )}
          {draft.fnKind !== 'polynomial' && draft.fnKind !== 'free' && (
            <div className="grid3">
              {(draft.fnKind === 'cosh' ? (['a', 'x0', 'c'] as const) : draft.fnKind === 'logarithmic' ? (['A', 'k', 'b', 'c'] as const) : draft.fnKind === 'sine' ? (['A', 'k', 'phi', 'c'] as const) : (['A', 'k', 'c'] as const)).map(
                (key) => (
                  <Field key={key} label={key === 'phi' ? 'φ (rad)' : key}>
                    <NumField value={draft.fn[key]} testid={`arc-p-${key}`} valid={key === 'a' ? (v) => v > 0 : undefined} onCommit={(v) => setFn({ [key]: v })} />
                  </Field>
                ),
              )}
            </div>
          )}
          {draft.fnKind === 'free' && (
            <Field label="y = f(x)">
              <input type="text" className="text expr" id="arc-expr" value={draft.expr} spellCheck={false} data-testid="arc-expr" onChange={(e) => set({ expr: e.target.value })} />
            </Field>
          )}
          {draft.fnKind !== 'free' && <p className="help expr-preview">y = {draftExpr(draft)}</p>}
          <div className="grid2" style={{ marginTop: 6 }}>
            <Field label="x inicial">
              <NumField value={draft.xi} unit="m" testid="arc-fxi" onCommit={(xi) => set({ xi })} />
            </Field>
            <Field label="x final">
              <NumField value={draft.xj} unit="m" testid="arc-fxj" onCommit={(xj) => set({ xj })} />
            </Field>
          </div>
        </>
      )}

      {draft.mode === 'funicular' && (
        <>
          {springings}
          <div className="grid2" style={{ marginTop: 6 }}>{riseField}</div>
          <Heading info="Cargas verticais no sentido da gravidade (−Y), em valores positivos. Por projeção: por metro de projeção horizontal (linear do início ao fim do vão). Peso próprio: por metro de comprimento do arco.">
            Cargas para a linha de pressões
          </Heading>
          <div className="grid3">
            <Field label="q início">
              <NumField value={draft.fun.qi} unit="kN/m" testid="fun-qi" valid={(v) => v >= 0} onCommit={(qi) => setFun({ qi, qj: draft.fun.qi === draft.fun.qj ? qi : draft.fun.qj })} />
            </Field>
            <Field label="q fim">
              <NumField value={draft.fun.qj} unit="kN/m" testid="fun-qj" valid={(v) => v >= 0} onCommit={(qj) => setFun({ qj })} />
            </Field>
            <Field label="Peso próprio g">
              <NumField value={draft.fun.g} unit="kN/m" testid="fun-g" valid={(v) => v >= 0} onCommit={(g) => setFun({ g })} />
            </Field>
          </div>
          {draft.fun.points.map((p, i) => (
            <div className="grid3" key={i} style={{ marginTop: 4 }}>
              <Field label={`Força ${i + 1}: x`}>
                <NumField value={p.x} unit="m" testid={`fun-px-${i}`} onCommit={(x) => setFun({ points: draft.fun.points.map((q, j) => (j === i ? { ...q, x } : q)) })} />
              </Field>
              <Field label="P">
                <NumField value={p.P} unit="kN" testid={`fun-pp-${i}`} valid={(v) => v >= 0} onCommit={(P) => setFun({ points: draft.fun.points.map((q, j) => (j === i ? { ...q, P } : q)) })} />
              </Field>
              <div className="field">
                <span>&nbsp;</span>
                <button className="btn danger" title="Remover a força" onClick={() => setFun({ points: draft.fun.points.filter((_, j) => j !== i) })}>
                  ✕
                </button>
              </div>
            </div>
          ))}
          <button
            className="btn outline"
            data-testid="fun-add-point"
            onClick={() => {
              const mid = complete(draft.pi) && complete(draft.pj) ? (draft.pi.x + draft.pj.x) / 2 : 0;
              setFun({ points: [...draft.fun.points, { x: mid, P: 50 }] });
            }}
          >
            + Força concentrada
          </button>
          <div className="row">
            <Check checked={draft.fun.applyLoads} testid="fun-apply" onChange={(applyLoads) => setFun({ applyLoads })}>
              Aplicar estas cargas ao arco
            </Check>
          </div>
          <div className="row">
            <Check checked={draft.fun.pinSupports} testid="fun-pins" onChange={(pinSupports) => setFun({ pinSupports })}>
              Apoios de 2º gênero nas nascenças
            </Check>
          </div>
          {curve && !('error' in curve) && <p className="help">Empuxo H = {(curve as { H?: number }).H?.toFixed(2).replace('.', ',')} kN</p>}
        </>
      )}

      <div className="grid2" style={{ marginTop: 6 }}>
        <Field label="Segmentos" info="Número de trechos retos em que cada arco é dividido para o cálculo (4 a 200).">
          <NumField value={draft.nSeg} testid="arc-nseg" valid={(v) => Number.isInteger(v) && v >= NSEG_MIN && v <= NSEG_MAX} onCommit={(nSeg) => set({ nSeg })} />
        </Field>
        <Field label="Seção transversal">
          <select className="sel" id="arc-section" value={draft.sectionId} onChange={(e) => set({ sectionId: e.target.value })}>
            {sections.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
      {(submitError ?? error) && (
        <div className="err" data-testid="arc-error">
          {submitError ?? error}
        </div>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn primary" disabled={!ready} data-testid="arc-submit" onClick={submit}>
          Criar arco
        </button>
        <button className="btn outline" onClick={onCancel}>
          Cancelar
        </button>
      </div>
    </FormScope>
  );
}

/** Edição do arco já criado: forma e altura (arco gerado entre nós) ou equação livre. */
export interface ArcEditDraft {
  shape: ArcShape;
  rise: number;
  expr: string;
  xi: number;
  xj: number;
  nSeg: number;
}

export function ArcEditFields({
  draft,
  setDraft,
  generated,
  error,
  onSubmit,
  onReset,
  onFree,
}: {
  draft: ArcEditDraft;
  setDraft(d: ArcEditDraft): void;
  generated: boolean;
  error: string | null;
  onSubmit(): void;
  onReset(): void;
  onFree?(): void;
}) {
  const set = (p: Partial<ArcEditDraft>) => setDraft({ ...draft, ...p });
  const free = !generated;
  const exprError = useMemo(() => {
    if (!free) return null;
    const c = compileArcCurve(draft.expr, draft.xi, draft.xj);
    return c.ok ? segError(draft.nSeg) : c.error;
  }, [free, draft]);
  return (
    <FormScope onSubmit={onSubmit} onCancel={onReset} testid="arc-edit">
      {generated ? (
        <div className="grid2">
          <Field label="Forma">
            <select className="sel" id="arcedit-shape" data-testid="arcedit-shape" value={draft.shape} onChange={(e) => set({ shape: e.target.value as ArcShape })}>
              {(Object.keys(SHAPE_LABEL) as ArcShape[]).map((k) => (
                <option key={k} value={k}>
                  {SHAPE_LABEL[k]}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Altura do arco f" info="Arco gerado entre as nascenças: mover uma delas refaz a curva com esta forma e esta altura.">
            <NumField value={draft.rise} unit="m" testid="arcedit-rise" valid={(v) => v > 0} onCommit={(rise) => set({ rise })} />
          </Field>
        </div>
      ) : (
        <>
          <Field label="y = f(x)" info={MODE_INFO.free}>
            <input type="text" className="text expr" id="arcedit-expr" value={draft.expr} spellCheck={false} data-testid="arcedit-expr" onChange={(e) => set({ expr: e.target.value })} />
          </Field>
          <div className="grid2" style={{ marginTop: 6 }}>
            <Field label="x inicial">
              <NumField value={draft.xi} unit="m" testid="arcedit-xi" onCommit={(xi) => set({ xi })} />
            </Field>
            <Field label="x final">
              <NumField value={draft.xj} unit="m" testid="arcedit-xj" onCommit={(xj) => set({ xj })} />
            </Field>
          </div>
        </>
      )}
      <div className="grid2" style={{ marginTop: 6 }}>
        <Field label="Segmentos" info="Número de trechos retos em que o arco é dividido para o cálculo (4 a 200).">
          <NumField value={draft.nSeg} testid="arcedit-nseg" valid={(v) => Number.isInteger(v) && v >= NSEG_MIN && v <= NSEG_MAX} onCommit={(nSeg) => set({ nSeg })} />
        </Field>
      </div>
      {(error ?? exprError) && (
        <div className="err" data-testid="arcedit-error">
          {error ?? exprError}
        </div>
      )}
      <div className="row" style={{ marginTop: 8 }}>
        <button className="btn primary" data-testid="arcedit-submit" disabled={!!exprError} onClick={onSubmit}>
          Aplicar ao arco
        </button>
        {generated && onFree && (
          <button className="btn outline" data-testid="arcedit-free" onClick={onFree}>
            Editar a equação
          </button>
        )}
      </div>
    </FormScope>
  );
}
