import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, Search, Check } from 'lucide-react';
import { useIsLightTheme } from '../lib/theme';

// Substituto do <select> nativo, com o mesmo jeito de usar:
//   <Select value={x} onChange={(e) => setX(e.target.value)} className="...">
//     <option value="a">A</option> ...
//   </Select>
// Abre um painel com busca e itens em "pílula"; o item sob o mouse fica roxo.

type Opt = { kind: 'option'; value: string; label: string; disabled: boolean; hidden: boolean } | { kind: 'group'; label: string };

type Props = Omit<React.HTMLAttributes<HTMLButtonElement>, 'onChange'> & {
  value?: string | number | readonly string[];
  defaultValue?: string | number;
  onChange?: (e: { target: { value: string }; currentTarget: { value: string } }) => void;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  children?: React.ReactNode;
};

const SEARCH_MIN = 6; // a busca aparece quando há pelo menos 6 opções

function textOf(node: React.ReactNode): string {
  if (node === null || node === undefined || typeof node === 'boolean') return '';
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(textOf).join('');
  if (React.isValidElement(node)) return textOf((node.props as { children?: React.ReactNode }).children);
  return '';
}

function collect(children: React.ReactNode, out: Opt[] = []): Opt[] {
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    const p = child.props as Record<string, any>;
    if (child.type === 'option') {
      const label = textOf(p.children);
      out.push({ kind: 'option', value: p.value !== undefined ? String(p.value) : label, label, disabled: !!p.disabled, hidden: !!p.hidden });
    } else if (child.type === 'optgroup') {
      out.push({ kind: 'group', label: String(p.label ?? '') });
      collect(p.children, out);
    } else {
      collect(p.children, out); // fragmentos
    }
  });
  return out;
}

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

export default function Select({ value, defaultValue, onChange, disabled, required: _r, name: _n, className = '', children, style, ...rest }: Props) {
  const light = useIsLightTheme();
  const all = useMemo(() => collect(children), [children]);
  const options = all.filter((o): o is Extract<Opt, { kind: 'option' }> => o.kind === 'option');

  const [inner, setInner] = useState(defaultValue !== undefined ? String(defaultValue) : options[0]?.value ?? '');
  const current = value !== undefined ? String(value) : inner;
  const selected = options.find((o) => o.value === current) ?? (value === undefined ? undefined : options[0]);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(-1);
  const [pos, setPos] = useState<{ left: number; top: number; width: number; maxH: number; up: boolean } | null>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const showSearch = options.filter((o) => !o.hidden).length >= SEARCH_MIN;
  const visible = useMemo(() => {
    const q = norm(query.trim());
    const res: Opt[] = [];
    let pendingGroup: Opt | null = null;
    for (const o of all) {
      if (o.kind === 'group') { pendingGroup = o; continue; }
      if (o.hidden) continue;
      if (q && !norm(o.label).includes(q)) continue;
      if (pendingGroup) { res.push(pendingGroup); pendingGroup = null; }
      res.push(o);
    }
    return res;
  }, [all, query]);
  const pickable = visible.filter((o): o is Extract<Opt, { kind: 'option' }> => o.kind === 'option' && !o.disabled);

  const place = () => {
    const el = btnRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const width = Math.max(r.width, 220);
    const below = window.innerHeight - r.bottom - 12;
    const above = r.top - 12;
    const up = below < 260 && above > below;
    const maxH = Math.min(380, up ? above : below);
    const left = Math.min(Math.max(8, r.left), window.innerWidth - width - 8);
    setPos({ left, top: up ? r.top - 6 : r.bottom + 6, width, maxH, up });
  };

  const openPanel = () => {
    if (disabled) return;
    place();
    setQuery('');
    setOpen(true);
  };
  const close = (focusBtn = true) => {
    setOpen(false);
    if (focusBtn) btnRef.current?.focus();
  };
  const choose = (v: string) => {
    if (value === undefined) setInner(v);
    if (v !== current) onChange?.({ target: { value: v }, currentTarget: { value: v } });
    close();
  };

  // ao abrir: foco na busca e item selecionado em destaque
  useLayoutEffect(() => {
    if (!open) return;
    const i = pickable.findIndex((o) => o.value === current);
    setActive(i);
    requestAnimationFrame(() => {
      if (showSearch) searchRef.current?.focus();
      else panelRef.current?.focus();
      listRef.current?.querySelector('[data-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => { if (open) setActive(query ? 0 : -1); }, [query, open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (panelRef.current?.contains(t) || btnRef.current?.contains(t)) return;
      close(false);
    };
    const onScroll = (e: Event) => {
      if (panelRef.current?.contains(e.target as Node)) return;
      place();
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('touchstart', onDown);
    window.addEventListener('resize', place);
    window.addEventListener('scroll', onScroll, true);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('touchstart', onDown);
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', onScroll, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === 'Tab') { close(false); return; }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!pickable.length) return;
      const d = e.key === 'ArrowDown' ? 1 : -1;
      const next = active < 0 ? (d > 0 ? 0 : pickable.length - 1) : (active + d + pickable.length) % pickable.length;
      setActive(next);
      listRef.current?.querySelector(`[data-idx="${next}"]`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      const o = pickable[active] ?? (pickable.length === 1 ? pickable[0] : undefined);
      if (o) choose(o.value);
    }
  };

  const onButtonKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); openPanel(); }
    rest.onKeyDown?.(e);
  };

  const panelTheme = light
    ? 'bg-white border-zinc-200 shadow-[0_18px_50px_-12px_rgba(15,23,42,0.35)]'
    : 'bg-zinc-900 border-zinc-800 shadow-[0_18px_50px_-12px_rgba(0,0,0,0.8)]';
  const itemIdle = light ? 'bg-zinc-100 text-zinc-700' : 'bg-zinc-800/70 text-zinc-200';
  const itemActive = 'bg-indigo-600 text-white shadow-[0_8px_20px_-6px_rgba(79,70,229,0.7)] scale-x-[1.08] scale-y-[1.04]';

  let idx = -1;
  return (
    <>
      <button
        {...rest}
        ref={btnRef}
        type="button"
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={(e) => { open ? close() : openPanel(); rest.onClick?.(e); }}
        onKeyDown={onButtonKey}
        style={style}
        className={`${className} inline-flex items-center justify-between gap-2 text-left ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span className="truncate">{selected?.label ?? ''}</span>
        <ChevronDown className={`w-3.5 h-3.5 shrink-0 opacity-60 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && pos && createPortal(
        <div
          ref={panelRef}
          tabIndex={-1}
          role="listbox"
          onKeyDown={onKeyDown}
          className={`fixed z-[9999] flex flex-col rounded-3xl border p-3 outline-none ${panelTheme}`}
          style={{
            left: pos.left,
            width: pos.width,
            maxHeight: pos.maxH,
            ...(pos.up ? { bottom: window.innerHeight - pos.top } : { top: pos.top }),
          }}
        >
          {showSearch && (
            <div className={`mb-2.5 flex items-center gap-2 rounded-xl border px-3 py-2 ${
              light ? 'border-indigo-300 bg-white focus-within:border-indigo-500' : 'border-indigo-500/40 bg-zinc-950 focus-within:border-indigo-500'
            }`}>
              <input
                ref={searchRef}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar..."
                className={`min-w-0 flex-1 bg-transparent text-xs outline-none ${light ? 'text-zinc-800 placeholder:text-zinc-400' : 'text-zinc-100 placeholder:text-zinc-500'}`}
              />
              <Search className="w-3.5 h-3.5 shrink-0 text-indigo-500" />
            </div>
          )}
          <div ref={listRef} className="-mx-3 flex-1 overflow-y-auto overflow-x-hidden px-3 py-1">
            <div className="flex flex-col gap-1.5">
              {visible.map((o, i) => {
                if (o.kind === 'group') {
                  return (
                    <div key={`g${i}`} className={`px-2 pt-2 text-[10px] font-bold uppercase tracking-wider ${light ? 'text-zinc-400' : 'text-zinc-500'}`}>
                      {o.label}
                    </div>
                  );
                }
                const pi = o.disabled ? -1 : ++idx;
                const isSel = o.value === current;
                const isAct = pi >= 0 && pi === active;
                return (
                  <button
                    key={`o${i}`}
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    data-idx={pi}
                    data-selected={isSel}
                    disabled={o.disabled}
                    onMouseEnter={() => pi >= 0 && setActive(pi)}
                    onMouseLeave={() => setActive(-1)}
                    onClick={() => choose(o.value)}
                    className={`relative flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-left text-xs font-medium transition-all duration-150 ${
                      o.disabled ? `${itemIdle} opacity-40 cursor-not-allowed` : `${isAct ? `${itemActive} z-10` : itemIdle} cursor-pointer`
                    } ${isSel && !isAct ? 'ring-1 ring-indigo-500 font-semibold' : ''}`}
                  >
                    <span className="truncate">{o.label || ' '}</span>
                    {isSel && <Check className={`w-3.5 h-3.5 shrink-0 ${isAct ? 'text-white' : 'text-indigo-500'}`} />}
                  </button>
                );
              })}
              {visible.length === 0 && (
                <div className={`py-4 text-center text-xs ${light ? 'text-zinc-400' : 'text-zinc-500'}`}>Nada encontrado</div>
              )}
            </div>
          </div>
        </div>,
        document.body,
      )}
    </>
  );
}
