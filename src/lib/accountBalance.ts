import type { BankAccount, Transaction, Transfer } from '../types';

// Saldo de uma conta respeitando a "data do saldo inicial":
// o saldo inicial vale no COMEÇO de initialBalanceDate. Lançamentos com data anterior
// já estão dentro dele (não são somados de novo); para datas anteriores, o cálculo
// volta no tempo a partir do saldo inicial.
//
// cutoff:
//  - omitido  → saldo com todos os lançamentos (saldo atual)
//  - 'AAAA-MM-DD' com inclusive=false → saldo no início desse dia (antes dos lançamentos dele)
//  - 'AAAA-MM-DD' com inclusive=true  → saldo no fim desse dia

type TxDateFn = (t: Transaction) => string;

export function accountBalance(
  acc: BankAccount,
  transactions: Transaction[],
  transfers: Transfer[],
  opts: { cutoff?: string; inclusive?: boolean; txDate?: TxDateFn } = {}
): number {
  const { cutoff, inclusive = false, txDate = (t) => t.date } = opts;
  const startDate = acc.initialBalanceDate || '';
  let bal = Number(acc.initialBalance || 0);

  const counted = (d: string) => (cutoff === undefined ? true : inclusive ? d <= cutoff : d < cutoff);

  const apply = (d: string, signed: number) => {
    if (!d) return;
    if (startDate && d < startDate) {
      // já incluído no saldo inicial: só desfaz se a data pedida for anterior a ele
      if (cutoff !== undefined && !counted(d)) bal -= signed;
    } else if (counted(d)) {
      bal += signed;
    }
  };

  transactions.forEach((t) => {
    if (t.accountId !== acc.id) return;
    apply(txDate(t), t.type === 'entrada' ? t.value : -t.value);
  });
  transfers.forEach((tf) => {
    if (tf.sourceAccountId === acc.id) apply(tf.date, -tf.value);
    if (tf.destinationAccountId === acc.id) apply(tf.date, tf.value);
  });
  return bal;
}

// Data em que os lançamentos de entrada/saída contam para o caixa (DRE, balanço)
export const cashDate: TxDateFn = (t) => t.dataRecebido || t.dataLancamento || t.date;
