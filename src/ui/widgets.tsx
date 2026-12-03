import { useEffect, useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { parseNumber } from './format';

/** Mostra um número sem ruído de ponto flutuante, com vírgula decimal. */
export function showNumber(v: number): string {
  if (!Number.isFinite(v)) return '';
  return String(Number(v.toPrecision(10))).replace('.', ',');
}

interface NumProps {
  /** Valor interno (unidades do núcleo). */
  value: number;
  /** Recebe o valor interno já convertido. */
  onCommit(v: number): void;
  unit?: string;
  /** valor_interno = valor_exibido × factor */
  factor?: number;
  valid?(v: number): boolean;
  disabled?: boolean;
  testid?: string;
  title?: string;
  inputRef?: Ref<HTMLInputElement>;
  /** Campo opcional: vazio confirma NaN (valor não informado). */
  optional?: boolean;
  placeholder?: string;
}

/**
 * Campo numérico: aceita vírgula ou ponto, aplica ao sair do campo ou com Enter. Valor não
 * finito (NaN) aparece vazio. Dentro de um FormScope, o Enter também envia o formulário.
 */
export function NumField({ value, onCommit, unit, factor = 1, valid, disabled, testid, title, inputRef, optional, placeholder }: NumProps) {
  const autoId = useId();
  const shown = showNumber(value / factor);
  const [draft, setDraft] = useState(shown);
  const [bad, setBad] = useState(false);
  const [editing, setEditing] = useState(false);

  useEffect(() => {
    if (!editing) {
      setDraft(shown);
      setBad(false);
    }
  }, [shown, editing]);

  const commit = () => {
    setEditing(false);
    if (optional && draft.trim() === '') {
      setBad(false);
      if (shown !== '') onCommit(NaN);
      return;
    }
    const v = parseNumber(draft);
    if (v === null || (valid && !valid(v * factor))) {
      setBad(true);
      setEditing(true);
      return;
    }
    setBad(false);
    if (showNumber(v) !== shown) onCommit(v * factor);
    else setDraft(shown);
  };

  return (
    <label className={`num${bad ? ' invalid' : ''}`} title={title}>
      <input
        type="text"
        inputMode="decimal"
        id={testid ?? autoId}
        ref={inputRef}
        value={draft}
        placeholder={placeholder}
        disabled={disabled}
        data-testid={testid}
        onFocus={() => setEditing(true)}
        onChange={(e) => {
          setEditing(true);
          setDraft(e.target.value);
          setBad(false);
        }}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'Escape') {
            setDraft(shown);
            setBad(false);
            setEditing(false);
            (e.target as HTMLInputElement).blur();
          }
        }}
      />
      {unit && <em>{unit}</em>}
    </label>
  );
}

/**
 * Explicação que abre numa janela suspensa: ao passar o mouse, ao receber o foco (teclado) ou ao
 * tocar no ⓘ (celular). Mantém os painéis limpos, sem parágrafos de ajuda fixos.
 */
export function Info({ text, testid }: { text: ReactNode; testid?: string }) {
  const [pos, setPos] = useState<{ left: number; top: number; above: boolean } | null>(null);
  const btn = useRef<HTMLButtonElement>(null);
  const id = useId();
  // hora em que abriu: o clique (ou toque) que vem logo depois do hover ou do foco não a fecha
  const openedAt = useRef(0);
  const show = () => {
    const r = btn.current?.getBoundingClientRect();
    if (!r) return;
    if (!pos) openedAt.current = Date.now();
    const W = 280;
    const left = Math.max(8, Math.min(r.left - 8, window.innerWidth - W - 8));
    const above = r.bottom + 160 > window.innerHeight;
    setPos({ left, top: above ? r.top - 6 : r.bottom + 6, above });
  };
  const hide = () => setPos(null);
  return (
    // passar o mouse abre e fecha; no toque, quem abre e fecha é o próprio toque (foco e clique)
    <span className="info" onPointerEnter={(e) => e.pointerType === 'mouse' && show()} onPointerLeave={(e) => e.pointerType === 'mouse' && hide()}>
      <button
        ref={btn}
        type="button"
        className="info-btn"
        aria-label="Explicação"
        aria-describedby={pos ? id : undefined}
        data-testid={testid}
        onFocus={show}
        onBlur={hide}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          if (!pos) show();
          else if (Date.now() - openedAt.current > 400) hide();
        }}
      >
        i
      </button>
      {pos &&
        createPortal(
          <span role="tooltip" id={id} className={`info-pop${pos.above ? ' above' : ''}`} style={{ left: pos.left, top: pos.top }} data-testid="info-pop">
            {text}
          </span>,
          document.body,
        )}
    </span>
  );
}

export function Field({ label, children, info }: { label: string; children: ReactNode; info?: ReactNode }) {
  return (
    <div className="field">
      <span>
        {label}
        {info && <Info text={info} />}
      </span>
      {children}
    </div>
  );
}

/** Título de grupo do painel, com explicação opcional em janela suspensa. */
export function Heading({ children, info, level = 4 }: { children: ReactNode; info?: ReactNode; level?: 3 | 4 }) {
  const H = level === 3 ? 'h3' : 'h4';
  return (
    <H className="with-info">
      {children}
      {info && <Info text={info} />}
    </H>
  );
}

export function Check({
  checked,
  onChange,
  children,
  testid,
  disabled,
  title,
  info,
}: {
  checked: boolean;
  onChange(v: boolean): void;
  children: ReactNode;
  testid?: string;
  disabled?: boolean;
  title?: string;
  info?: ReactNode;
}) {
  const autoId = useId();
  return (
    <span className="check-wrap">
      <label className="check" title={title}>
        <input type="checkbox" id={testid ?? autoId} checked={checked} disabled={disabled} data-testid={testid} onChange={(e) => onChange(e.target.checked)} />
        {children}
      </label>
      {info && <Info text={info} />}
    </span>
  );
}

/**
 * Formulário de criação ou edição: Enter num campo de texto (depois de o campo confirmar o
 * valor) envia, a não ser que algum campo esteja com valor inválido; Esc cancela e segue
 * adiante (a página aplica a ordem do Esc). O envio roda depois de o React aplicar o valor.
 */
export function FormScope({ onSubmit, onCancel, children, testid }: { onSubmit(): void; onCancel?(): void; children: ReactNode; testid?: string }) {
  const latest = useRef({ onSubmit, onCancel });
  latest.current = { onSubmit, onCancel };
  const ref = useRef<HTMLDivElement>(null);
  return (
    <div
      ref={ref}
      className="form-scope"
      data-testid={testid}
      onKeyDown={(e) => {
        const t = e.target as HTMLInputElement;
        const isText = t.tagName === 'INPUT' && t.type !== 'checkbox' && t.type !== 'radio';
        if (e.key === 'Enter' && isText) {
          e.preventDefault();
          setTimeout(() => {
            // campo com valor inválido: não envia e devolve o foco a ele
            const bad = ref.current?.querySelector<HTMLInputElement>('.num.invalid input');
            if (bad) {
              bad.focus();
              return;
            }
            latest.current.onSubmit();
          }, 0);
        } else if (e.key === 'Escape') {
          setTimeout(() => latest.current.onCancel?.(), 0);
        }
      }}
    >
      {children}
    </div>
  );
}
