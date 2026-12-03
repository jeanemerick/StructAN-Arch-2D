import type { Id, Model } from '../../model/types';
import { defaultPath, liAreas, type Effect, type InfluenceLine, type Vehicle, type VehiclePosition } from '../../solver/influence';
import { formatValue } from '../format';
import { effectLabel } from '../InfluenceLayer';
import { Check, Field, FormScope, Heading, Info, NumField } from '../widgets';

export type Dir = 'fx' | 'fy' | 'mz';

/** Escolhas do painel de linhas de influência (o que o cálculo e o desenho precisam). */
export interface InfluenceSetup {
  kind: 'reaction' | 'section';
  nodeId: Id;
  dir: Dir;
  memberId: Id;
  /** Barra: distância ao nó inicial, ao longo da barra (m); arco: abscissa x (m). NaN = meio. */
  pos: number;
  effort: 'N' | 'Q' | 'M';
  /** Barras e arcos do caminho da carga móvel; null = o caminho padrão. */
  path: Id[] | null;
  divisions: number;
  vehicle: Vehicle;
  show: 'max' | 'min' | 'none';
}

export const DEFAULT_VEHICLE: Vehicle = {
  loads: [
    { P: 100, d: 0 },
    { P: 100, d: 1.5 },
    { P: 100, d: 3 },
  ],
  q: 10,
};

export function defaultSetup(): InfluenceSetup {
  return { kind: 'section', nodeId: '', dir: 'fy', memberId: '', pos: NaN, effort: 'M', path: null, divisions: 24, vehicle: DEFAULT_VEHICLE, show: 'max' };
}

const DIR_LABEL: Record<Dir, string> = { fx: 'Horizontal (Rx)', fy: 'Vertical (Ry)', mz: 'Momento (Mz)' };
const EFFORT_LABEL = { N: 'Esforço normal (N)', Q: 'Esforço cortante (Q)', M: 'Momento fletor (M)' } as const;

const supportDirs = (m: Model, id: Id): Dir[] => {
  const s = m.nodes.find((n) => n.id === id)?.support;
  if (!s) return [];
  const out: Dir[] = [];
  if (s.rx || (s.kx ?? 0) > 0) out.push('fx');
  if (s.ry || (s.ky ?? 0) > 0) out.push('fy');
  if (s.rz || (s.kz ?? 0) > 0) out.push('mz');
  return out;
};

const memberEnds = (m: Model, id: Id) => {
  const k = m.members.find((q) => q.id === id);
  const a = k && m.nodes.find((n) => n.id === k.ni);
  const b = k && m.nodes.find((n) => n.id === k.nj);
  return k && a && b ? { k, a, b, L: Math.hypot(b.x - a.x, b.y - a.y) } : null;
};

/** As escolhas valendo para o modelo atual: ids que sumiram voltam ao padrão. */
export function effectiveSetup(m: Model, s: InfluenceSetup): InfluenceSetup {
  const supports = m.nodes.filter((n) => n.support && supportDirs(m, n.id).length > 0);
  const nodeId = supports.some((n) => n.id === s.nodeId) ? s.nodeId : (supports[0]?.id ?? '');
  const dirs = nodeId ? supportDirs(m, nodeId) : [];
  const dir = dirs.includes(s.dir) ? s.dir : dirs.includes('fy') ? 'fy' : (dirs[0] ?? 'fy');
  const memberId = m.members.some((k) => k.id === s.memberId) ? s.memberId : (defaultPath(m)[0] ?? m.members[0]?.id ?? '');
  const e = memberId ? memberEnds(m, memberId) : null;
  let pos = s.pos;
  if (e && (!Number.isFinite(pos) || memberId !== s.memberId)) pos = e.k.kind === 'bar' ? e.L / 2 : (e.a.x + e.b.x) / 2;
  const path = s.path ? s.path.filter((id) => m.members.some((k) => k.id === id)) : defaultPath(m);
  return { ...s, nodeId, dir, memberId, pos, path };
}

/** Efeito e caminho para o cálculo, ou a mensagem do que falta. */
export function setupEffect(m: Model, s0: InfluenceSetup): { effect: Effect; path: Id[] } | string {
  const s = effectiveSetup(m, s0);
  if (!s.path || s.path.length === 0) return 'Escolha ao menos uma barra ou arco para o caminho da carga móvel';
  if (s.kind === 'reaction') {
    if (!s.nodeId) return 'O modelo não tem apoios: inclua um apoio para calcular a linha de influência de uma reação';
    return { effect: { kind: 'reaction', nodeId: s.nodeId, dir: s.dir }, path: s.path };
  }
  const e = memberEnds(m, s.memberId);
  if (!e) return 'Escolha a barra ou o arco da seção';
  if (e.k.kind === 'bar') {
    if (!(s.pos >= 0 && s.pos <= e.L + 1e-9)) return `A seção precisa estar entre 0 e ${formatValue(e.L)} m do nó inicial da barra`;
    return { effect: { kind: 'section', memberId: e.k.id, at: Math.min(1, s.pos / e.L), effort: s.effort }, path: s.path };
  }
  const [x0, x1] = [Math.min(e.a.x, e.b.x), Math.max(e.a.x, e.b.x)];
  if (!(s.pos >= x0 - 1e-9 && s.pos <= x1 + 1e-9)) return `A seção do arco precisa ter abscissa entre ${formatValue(x0)} e ${formatValue(x1)} m`;
  return { effect: { kind: 'section', memberId: e.k.id, at: s.pos, effort: s.effort }, path: s.path };
}

interface Props {
  model: Model;
  setup: InfluenceSetup;
  setSetup(s: InfluenceSetup): void;
  li: InfluenceLine | null;
  env: { max: VehiclePosition; min: VehiclePosition } | null;
  error: string | null;
  busy: boolean;
  onCalc(): void;
}

const memberText = (m: Model, id: Id) => {
  const k = m.members.find((q) => q.id === id)!;
  return `${k.kind === 'arc' ? 'Arco' : 'Barra'} ${k.id}`;
};

export function InfluencePanel({ model, setup, setSetup, li, env, error, busy, onCalc }: Props) {
  const s = effectiveSetup(model, setup);
  // guarda as escolhas valendo, menos o caminho: o padrão (null) continua acompanhando o modelo
  const set = (p: Partial<InfluenceSetup>) => setSetup({ ...s, path: setup.path, ...p });
  const supports = model.nodes.filter((n) => n.support && supportDirs(model, n.id).length > 0);
  const e = s.memberId ? memberEnds(model, s.memberId) : null;
  const path = new Set(s.path ?? []);
  const setVehicle = (p: Partial<Vehicle>) => set({ vehicle: { ...s.vehicle, ...p } });
  const areas = li ? liAreas(li) : null;
  const unit = li ? li.unit.split('/')[0] : '';
  // área da LI: (efeito/kN)·m
  const areaUnit = unit === 'kN' ? 'm' : 'm²';

  return (
    <div className="influence-panel" data-testid="influence-panel">
      <FormScope onSubmit={onCalc} testid="influence-form">
        <Heading
          level={3}
          info={
            <>
              A linha de influência mostra quanto vale um efeito (reação de apoio, ou N, Q ou M numa seção) quando uma força unitária vertical, no sentido da gravidade, percorre a estrutura. As
              ordenadas positivas são desenhadas no sentido da força, como na deformada de Müller-Breslau, com os sinais marcados nas áreas.
            </>
          }
        >
          Linhas de influência
        </Heading>
        <Field label="Efeito">
          <select className="sel" id="li-kind" data-testid="li-kind" value={s.kind} onChange={(ev) => set({ kind: ev.target.value as InfluenceSetup['kind'] })}>
            <option value="section">Esforço numa seção</option>
            <option value="reaction">Reação de apoio</option>
          </select>
        </Field>
        {s.kind === 'reaction' ? (
          supports.length === 0 ? (
            <p className="help">O modelo não tem apoios.</p>
          ) : (
            <div className="grid2">
              <Field label="Apoio">
                <select className="sel" id="li-node" data-testid="li-node" value={s.nodeId} onChange={(ev) => set({ nodeId: ev.target.value })}>
                  {supports.map((n) => (
                    <option key={n.id} value={n.id}>
                      Nó {n.id} ({formatValue(n.x)}; {formatValue(n.y)})
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Direção">
                <select className="sel" id="li-dir" data-testid="li-dir" value={s.dir} onChange={(ev) => set({ dir: ev.target.value as Dir })}>
                  {supportDirs(model, s.nodeId).map((d) => (
                    <option key={d} value={d}>
                      {DIR_LABEL[d]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )
        ) : (
          <>
            <div className="grid2">
              <Field label="Barra ou arco">
                <select className="sel" id="li-member" data-testid="li-member" value={s.memberId} onChange={(ev) => set({ memberId: ev.target.value, pos: NaN })}>
                  {model.members.map((k) => (
                    <option key={k.id} value={k.id}>
                      {memberText(model, k.id)}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="Esforço">
                <select className="sel" id="li-effort" data-testid="li-effort" value={s.effort} onChange={(ev) => set({ effort: ev.target.value as InfluenceSetup['effort'] })}>
                  {(['M', 'Q', 'N'] as const).map((k) => (
                    <option key={k} value={k}>
                      {EFFORT_LABEL[k]}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            {e && (
              <Field
                label={e.k.kind === 'bar' ? 'Distância da seção ao nó inicial' : 'Abscissa x da seção'}
                info={
                  e.k.kind === 'bar'
                    ? `Medida ao longo da barra, a partir do nó ${e.k.ni} (comprimento ${formatValue(e.L)} m). O efeito é lido do lado do nó inicial; num salto, o desenho mostra os dois limites.`
                    : `Abscissa global x da seção, entre ${formatValue(Math.min(e.a.x, e.b.x))} e ${formatValue(Math.max(e.a.x, e.b.x))} m.`
                }
              >
                <NumField value={s.pos} unit="m" testid="li-pos" onCommit={(pos) => set({ pos })} />
              </Field>
            )}
          </>
        )}

        <Heading info="Barras e arcos por onde passa a carga móvel. Precisam avançar em x sem se sobrepor na horizontal (por exemplo, a viga de um pórtico, sem os pilares; ou o arco, sem o tirante).">
          Caminho da carga móvel
        </Heading>
        <div className="li-path" data-testid="li-path">
          {model.members.map((k) => (
            <Check
              key={k.id}
              checked={path.has(k.id)}
              testid={`li-path-${k.id}`}
              onChange={(on) => set({ path: on ? [...path, k.id] : [...path].filter((id) => id !== k.id) })}
            >
              {memberText(model, k.id)}
            </Check>
          ))}
        </div>
        <Field label="Posições da carga por barra" info="Quantas posições da força unitária são calculadas em cada barra ou arco do caminho. Mais posições dão uma curva mais fina e um cálculo mais demorado.">
          <NumField value={s.divisions} testid="li-divisions" valid={(v) => Number.isInteger(v) && v >= 2 && v <= 200} onCommit={(divisions) => set({ divisions })} />
        </Field>
        <div className="row">
          <button className="btn primary" data-testid="li-calc" disabled={busy} onClick={onCalc}>
            {busy ? 'Calculando…' : 'Calcular linha de influência'}
          </button>
        </div>
      </FormScope>
      {error && (
        <p className="err" role="alert" data-testid="li-error">
          {error}
        </p>
      )}
      {li && areas && (
        <div className="li-result" data-testid="li-result">
          <p className="help">{effectLabel(model, li.effect)}</p>
          <table className="kv">
            <tbody>
              <tr>
                <th>Maior ordenada</th>
                <td data-testid="li-max">
                  {formatValue(Math.max(0, ...li.points.map((p) => p.value)))} {li.unit}
                </td>
              </tr>
              <tr>
                <th>Menor ordenada</th>
                <td data-testid="li-min">
                  {formatValue(Math.min(0, ...li.points.map((p) => p.value)))} {li.unit}
                </td>
              </tr>
              <tr>
                <th>Área positiva</th>
                <td>
                  {formatValue(areas.pos)} {areaUnit}
                </td>
              </tr>
              <tr>
                <th>Área negativa</th>
                <td>
                  {formatValue(areas.neg)} {areaUnit}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      )}

      <Heading info="Veículo de cálculo: forças concentradas com as distâncias entre si (medidas da primeira força) e uma carga distribuída q. As forças vão para a posição mais desfavorável, nos dois sentidos de marcha; q entra só nos trechos em que aumenta o efeito procurado.">
        Trem-tipo
      </Heading>
      <table className="coord-table" data-testid="tt-table">
        <thead>
          <tr>
            <th>#</th>
            <th>P (kN)</th>
            <th>
              Dist. (m)
              <Info text="Distância da força à primeira força do trem-tipo." />
            </th>
            <th />
          </tr>
        </thead>
        <tbody>
          {s.vehicle.loads.map((l, i) => (
            <tr key={i}>
              <td>{i + 1}</td>
              <td>
                <NumField value={l.P} testid={`tt-p-${i}`} valid={(v) => v >= 0} onCommit={(P) => setVehicle({ loads: s.vehicle.loads.map((q, j) => (j === i ? { ...q, P } : q)) })} />
              </td>
              <td>
                <NumField value={l.d} testid={`tt-d-${i}`} valid={(v) => v >= 0} disabled={i === 0} onCommit={(d) => setVehicle({ loads: s.vehicle.loads.map((q, j) => (j === i ? { ...q, d } : q)) })} />
              </td>
              <td>
                {i > 0 && (
                  <button className="btn danger small" title="Remover a força" onClick={() => setVehicle({ loads: s.vehicle.loads.filter((_, j) => j !== i) })}>
                    ✕
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="row">
        <button
          className="btn outline"
          data-testid="tt-add"
          onClick={() => {
            const last = s.vehicle.loads[s.vehicle.loads.length - 1];
            setVehicle({ loads: [...s.vehicle.loads, { P: last?.P ?? 100, d: (last?.d ?? 0) + 1.5 }] });
          }}
        >
          + Força concentrada
        </button>
      </div>
      <Field label="Carga distribuída q" info="Carga uniforme do trem-tipo (multidão), aplicada nos trechos da linha de influência com o sinal do efeito procurado.">
        <NumField value={s.vehicle.q} unit="kN/m" testid="tt-q" valid={(v) => v >= 0} onCommit={(q) => setVehicle({ q })} />
      </Field>
      {env && li && (
        <div className="li-result" data-testid="tt-result">
          <table className="kv">
            <tbody>
              <tr>
                <th>Valor máximo</th>
                <td data-testid="tt-max">
                  {formatValue(env.max.value)} {unit}
                </td>
              </tr>
              <tr>
                <th>Valor mínimo</th>
                <td data-testid="tt-min">
                  {formatValue(env.min.value)} {unit}
                </td>
              </tr>
            </tbody>
          </table>
          <Field label="Posição desenhada">
            <select className="sel" id="tt-show" data-testid="tt-show" value={s.show} onChange={(ev) => set({ show: ev.target.value as InfluenceSetup['show'] })}>
              <option value="max">A do valor máximo</option>
              <option value="min">A do valor mínimo</option>
              <option value="none">Nenhuma</option>
            </select>
          </Field>
        </div>
      )}
      {!li && !error && <p className="help">Escolha o efeito e o caminho e clique em Calcular. O diagrama aparece no desenho, sob a estrutura.</p>}
    </div>
  );
}
