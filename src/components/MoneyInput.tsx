import React from 'react';

// Campo de valor em reais com casas decimais automáticas (estilo caixa registradora):
// digitar 1 2 3 4 mostra "12,34". Mostra no formato brasileiro (1.234,56), mas entrega
// para o formulário o número com ponto ("1234.56"), como os campos antigos entregavam.

type Props = Omit<React.InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange' | 'type' | 'min' | 'step'> & {
  value: string | number | null | undefined;
  onValueChange: (value: string) => void;
  allowNegative?: boolean; // ex.: saldo inicial de conta no vermelho
  min?: number | string;   // aceito por compatibilidade; a validação fica no salvar
};

const fmt = new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

function toCents(value: Props['value']): number | null {
  if (value === null || value === undefined || value === '') return null;
  const n = typeof value === 'number' ? value : Number(String(value).replace(',', '.'));
  return Number.isFinite(n) ? Math.round(n * 100) : null;
}

// Texto colado: "1.234,56", "1234,5", "1234.56", "R$ 12" → centavos
export function parsePastedMoney(text: string): number | null {
  const neg = /-/.test(text);
  let t = text.replace(/[^\d.,]/g, '');
  if (!t) return null;
  const lastSep = Math.max(t.lastIndexOf(','), t.lastIndexOf('.'));
  const decimals = lastSep >= 0 ? t.length - lastSep - 1 : 0;
  let n: number;
  if (lastSep >= 0 && decimals > 0 && decimals <= 2) {
    n = Number(t.slice(0, lastSep).replace(/[.,]/g, '') + '.' + t.slice(lastSep + 1));
  } else {
    n = Number(t.replace(/[.,]/g, ''));
  }
  if (!Number.isFinite(n)) return null;
  return Math.round(n * 100) * (neg ? -1 : 1);
}

export default function MoneyInput({ value, onValueChange, allowNegative = false, min: _min, className = '', ...rest }: Props) {
  const cents = toCents(value);
  const negative = cents !== null && cents < 0;
  const display = cents === null ? '' : (negative ? '-' : '') + fmt.format(Math.abs(cents) / 100);

  const emit = (c: number | null) => {
    if (c === null) onValueChange('');
    else onValueChange((c / 100).toFixed(2));
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const raw = e.target.value;
    const digits = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 13);
    const c = digits ? parseInt(digits, 10) : 0;
    if (c === 0) return emit(null); // apagou tudo: campo vazio
    // sinal: um "-" a mais troca o sinal (teclado do celular); apagar o "-" deixa positivo
    let neg = negative;
    if (allowNegative) {
      const minus = (raw.match(/-/g) || []).length;
      const had = negative ? 1 : 0;
      if (minus > had) neg = !negative;
      else if (minus < had) neg = false;
    }
    emit(allowNegative && neg ? -c : c);
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const c = parsePastedMoney(e.clipboardData.getData('text'));
    if (c === null) return;
    e.preventDefault();
    emit(allowNegative ? c : Math.abs(c));
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    // "-" troca o sinal em qualquer posição do cursor
    if (allowNegative && e.key === '-') {
      e.preventDefault();
      if (cents !== null) emit(-cents);
    }
    rest.onKeyDown?.(e);
  };

  // cursor sempre no fim: os dígitos entram pela direita
  const keepCaretAtEnd = (e: React.SyntheticEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const end = el.value.length;
    if (el.selectionStart === el.selectionEnd && el.selectionStart !== end) el.setSelectionRange(end, end);
  };

  return (
    <div className="relative">
      <input
        {...rest}
        type="text"
        inputMode={allowNegative ? 'text' : 'numeric'}
        autoComplete="off"
        value={display}
        onChange={handleChange}
        onPaste={handlePaste}
        onKeyDown={handleKeyDown}
        onClick={keepCaretAtEnd}
        onFocus={(e) => { keepCaretAtEnd(e); rest.onFocus?.(e); }}
        className={`${className} ${allowNegative ? 'pr-9' : ''}`}
      />
      {allowNegative && (
        <button
          type="button"
          tabIndex={-1}
          onClick={() => cents !== null && emit(-cents)}
          className="absolute right-1.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-md text-xs font-bold text-zinc-400 hover:text-white hover:bg-zinc-700/60 cursor-pointer"
          title="Trocar sinal (positivo/negativo)"
        >
          ±
        </button>
      )}
    </div>
  );
}
