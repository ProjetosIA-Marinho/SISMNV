import { supabase } from './supabase';
import type { TransactionCategory } from '../types';

// Leitura de comprovante por IA: o arquivo vai para /api/scan-receipt (servidor),
// que chama o Gemini. Os campos voltam para o usuário revisar antes de salvar.

export type FormaPagamento = 'pix' | 'boleto' | 'cartão' | 'dinheiro' | 'débito automático' | 'transferência' | 'cheque' | '';

export interface ReceiptScanResult {
  tipo: 'entrada' | 'saida';
  valor: number;
  data: string;
  vencimento?: string;
  descricao: string;
  favorecido: string;
  documento?: string;
  formaPagamento: FormaPagamento;
  categoriaId?: string;
  subcategoria?: string;
  observacao?: string;
  legivel: boolean;
  avisos?: string[];
}

const MAX_SIDE = 1600;

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(r.result as string);
    r.onerror = () => reject(new Error('Não foi possível ler o arquivo.'));
    r.readAsDataURL(file);
  });
}

// Reduz fotos grandes (câmera do celular) para JPEG de até 1600px: envio rápido e legível para a IA.
export async function prepareReceiptImage(dataUrl: string): Promise<string> {
  if (!dataUrl.startsWith('data:image/') || dataUrl.startsWith('data:image/svg')) return dataUrl;
  const img = new Image();
  img.src = dataUrl;
  try {
    await img.decode();
  } catch {
    return dataUrl; // formato que o navegador não abre (ex: HEIC): envia como está
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(img.naturalWidth * scale);
  canvas.height = Math.round(img.naturalHeight * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return dataUrl;
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', 0.85);
}

export async function fileToReceiptDataUrl(file: File): Promise<string> {
  const raw = await readAsDataUrl(file);
  return file.type === 'application/pdf' ? raw : prepareReceiptImage(raw);
}

export async function scanReceipt(
  dataUrl: string,
  categories: TransactionCategory[],
  typeHint?: 'entrada' | 'saida'
): Promise<ReceiptScanResult> {
  const match = /^data:([^;]+);base64,(.*)$/.exec(dataUrl);
  if (!match) throw new Error('Formato de arquivo não suportado.');
  const [, mimeType, data] = match;

  const { data: sess } = await supabase.auth.getSession();
  const token = sess.session?.access_token;
  if (!token) throw new Error('Sua sessão expirou. Entre novamente.');

  let res: Response;
  try {
    res = await fetch('/api/scan-receipt', {
      method: 'POST',
      signal: AbortSignal.timeout(70_000), // nunca fica girando para sempre
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({
        mimeType,
        data,
        typeHint,
        categories: categories.map((c) => ({ id: c.id, name: c.name, type: c.type, subcategories: c.subcategories })),
      }),
    });
  } catch (err: any) {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error('A leitura demorou demais. Tente de novo.');
    }
    throw new Error('Sem conexão com o servidor. Verifique a internet.');
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body?.error || `Erro ${res.status} ao ler o comprovante.`);
  return body as ReceiptScanResult;
}
