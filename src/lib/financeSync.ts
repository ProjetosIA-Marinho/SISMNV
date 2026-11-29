import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase, isSupabaseConfigured } from './supabase';

// Sincroniza as coleções do Financeiro com a tabela public.finance_store do Supabase.
// - Ao abrir: baixa os dados do servidor e substitui os do aparelho.
// - Ao mudar algo: grava no servidor (com pequeno atraso para juntar várias mudanças).
// - Tempo real: mudanças feitas em outro aparelho aparecem aqui sozinhas.
// - Se o servidor ainda estiver vazio, NADA é enviado automaticamente: o usuário escolhe
//   em qual aparelho estão os dados certos e clica em "Enviar dados deste aparelho".
// O localStorage continua como cópia local (abre rápido e funciona sem internet).

export type FinanceKey =
  | 'accounts' | 'credit_cards' | 'entities' | 'categories'
  | 'transactions' | 'transfers' | 'fixed_assets';

export type SyncStatus = 'disabled' | 'loading' | 'empty' | 'synced' | 'saving' | 'error';

export interface SyncEntry {
  key: FinanceKey;
  value: unknown;
  set: (value: any) => void;
}

const SAVE_DELAY_MS = 800;

export function useFinanceCloudSync(entries: SyncEntry[]) {
  const [status, setStatus] = useState<SyncStatus>(isSupabaseConfigured ? 'loading' : 'disabled');
  const [lastError, setLastError] = useState<string | null>(null);
  const [lastSyncedAt, setLastSyncedAt] = useState<Date | null>(null);

  const entriesRef = useRef(entries);
  entriesRef.current = entries;
  const syncedJson = useRef<Partial<Record<FinanceKey, string>>>({});
  const timers = useRef<Partial<Record<FinanceKey, ReturnType<typeof setTimeout>>>>({});
  const pending = useRef(0);
  const statusRef = useRef(status);
  statusRef.current = status;

  const applyRemote = useCallback((key: FinanceKey, data: unknown) => {
    const json = JSON.stringify(data);
    if (syncedJson.current[key] === json) return;
    syncedJson.current[key] = json;
    entriesRef.current.find((e) => e.key === key)?.set(data);
  }, []);

  const saveKey = useCallback(async (key: FinanceKey, value: unknown) => {
    const json = JSON.stringify(value);
    pending.current += 1;
    setStatus('saving');
    const { error } = await supabase.from('finance_store').upsert({ key, data: value });
    pending.current -= 1;
    if (error) {
      setLastError(error.message);
      setStatus('error');
      return false;
    }
    syncedJson.current[key] = json;
    setLastSyncedAt(new Date());
    if (pending.current === 0) setStatus('synced');
    return true;
  }, []);

  // 1) Carga inicial + tempo real
  const loadedFromServer = useRef(false);
  const loadRemote = useCallback(async (isCancelled: () => boolean = () => false) => {
    setStatus('loading');
    setLastError(null);
    const { data, error } = await supabase.from('finance_store').select('key, data');
    if (isCancelled()) return;
    if (error) {
      setLastError(error.message);
      setStatus('error');
      return;
    }
    loadedFromServer.current = true;
    if (!data || data.length === 0) {
      setStatus('empty');
      return;
    }
    for (const row of data) applyRemote(row.key as FinanceKey, row.data);
    // coleções que ainda não existem no servidor são enviadas pelo efeito de gravação
    setLastSyncedAt(new Date());
    setStatus('synced');
  }, [applyRemote]);

  useEffect(() => {
    if (!isSupabaseConfigured) return;
    let cancelled = false;
    loadRemote(() => cancelled);

    const channel = supabase
      .channel('finance_store_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'finance_store' }, (payload) => {
        const row = payload.new as { key?: FinanceKey; data?: unknown };
        if (row?.key && row.data !== undefined) applyRemote(row.key, row.data);
      })
      .subscribe();

    return () => {
      cancelled = true;
      supabase.removeChannel(channel);
    };
  }, [applyRemote, loadRemote]);

  // 2) Gravação das mudanças locais
  const values = entries.map((e) => e.value);
  useEffect(() => {
    if (statusRef.current !== 'synced' && statusRef.current !== 'saving') return;
    for (const { key, value } of entriesRef.current) {
      if (JSON.stringify(value) === syncedJson.current[key]) continue;
      clearTimeout(timers.current[key]);
      timers.current[key] = setTimeout(() => {
        delete timers.current[key];
        saveKey(key, value);
      }, SAVE_DELAY_MS);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...values, status === 'synced' || status === 'saving']);

  // grava o que estiver pendente se o app for fechado
  useEffect(() => {
    const flush = () => {
      for (const key of Object.keys(timers.current) as FinanceKey[]) {
        clearTimeout(timers.current[key]);
        delete timers.current[key];
        const entry = entriesRef.current.find((e) => e.key === key);
        if (entry) saveKey(key, entry.value);
      }
    };
    window.addEventListener('pagehide', flush);
    return () => {
      window.removeEventListener('pagehide', flush);
      flush();
    };
  }, [saveKey]);

  // 3) Primeiro envio (servidor vazio) ou nova tentativa após erro
  const uploadLocal = useCallback(async () => {
    setLastError(null);
    let ok = true;
    for (const { key, value } of entriesRef.current) {
      ok = (await saveKey(key, value)) && ok;
    }
    if (ok) setStatus('synced');
  }, [saveKey]);

  // Após erro: se os dados do servidor nunca foram carregados, tenta carregar de novo
  // (para não sobrescrever o servidor com a cópia antiga do aparelho); senão, regrava.
  const retry = useCallback(() => {
    if (loadedFromServer.current) return uploadLocal();
    return loadRemote();
  }, [uploadLocal, loadRemote]);

  return { status, lastError, lastSyncedAt, uploadLocal, retry };
}
