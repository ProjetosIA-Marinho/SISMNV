// Função do servidor (Vercel): lê um comprovante/recibo com o Gemini e devolve os campos do lançamento.
// A chave GEMINI_API_KEY fica só no servidor (Vercel → Settings → Environment Variables).
// Só membros autorizados do SISMNV (login Supabase + tabela sismnv_members) podem usar.

const SUPABASE_URL = process.env.VITE_SUPABASE_URL || 'https://ueywhesxjcvjzfnjjgwf.supabase.co';
const SUPABASE_ANON_KEY =
  process.env.VITE_SUPABASE_ANON_KEY ||
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InVleXdoZXN4amN2anpmbmpqZ3dmIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTU5NTQyMTAsImV4cCI6MjExMTUzMDIxMH0.a9f57LAMa7BMrpm662Mr2JEYjYwRLdE6PuUqbLgnhA0';
const MODELS = [process.env.GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-flash-latest'].filter(
  (m, i, all): m is string => !!m && all.indexOf(m) === i
);
const ALLOWED_MIME = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'];
const MAX_BASE64 = 4_000_000; // ~3 MB de arquivo

type Cat = { id: string; name: string; type: string; subcategories?: string[] };

async function isMember(token: string): Promise<boolean> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/is_sismnv_member`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: '{}',
  });
  if (!res.ok) return false;
  return (await res.json()) === true;
}

const RESPONSE_SCHEMA = {
  type: 'OBJECT',
  properties: {
    tipo: { type: 'STRING', enum: ['entrada', 'saida'], description: 'saida = pagamento/compra/despesa feita pela igreja; entrada = valor recebido pela igreja' },
    valor: { type: 'NUMBER', description: 'Valor total pago/recebido, em reais, com ponto decimal' },
    data: { type: 'STRING', description: 'Data do pagamento no formato AAAA-MM-DD' },
    vencimento: { type: 'STRING', description: 'Data de vencimento AAAA-MM-DD, se for boleto/fatura; senão vazio' },
    descricao: { type: 'STRING', description: 'Descrição curta do lançamento, em português (ex: "Conta de energia - Enel", "Compra de materiais de limpeza")' },
    favorecido: { type: 'STRING', description: 'Nome de quem recebeu o dinheiro (em despesas) ou de quem pagou (em receitas)' },
    documento: { type: 'STRING', description: 'CPF/CNPJ do favorecido/pagador, se aparecer' },
    formaPagamento: { type: 'STRING', enum: ['pix', 'boleto', 'cartão', 'dinheiro', 'débito automático', 'transferência', 'cheque'], description: 'Omita se o comprovante não mostrar a forma de pagamento' },
    categoriaId: { type: 'STRING', description: 'id da categoria da lista que melhor combina, ou vazio' },
    subcategoria: { type: 'STRING', description: 'subcategoria da categoria escolhida que melhor combina, ou vazio' },
    observacao: { type: 'STRING', description: 'Detalhes úteis: nº do documento, ID da transação Pix, itens principais' },
    legivel: { type: 'BOOLEAN', description: 'false se a imagem não for um comprovante ou estiver ilegível' },
    avisos: { type: 'ARRAY', items: { type: 'STRING' }, description: 'Campos incertos que o usuário deve conferir' },
  },
  required: ['tipo', 'valor', 'data', 'descricao', 'favorecido', 'legivel'],
};

export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Método não permitido.' });

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return res.status(503).json({ error: 'Leitura por IA não configurada: falta a variável GEMINI_API_KEY na Vercel.' });
  }

  const token = String(req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  if (!token) return res.status(401).json({ error: 'Faça login novamente.' });
  try {
    if (!(await isMember(token))) return res.status(403).json({ error: 'Usuário sem permissão no SISMNV.' });
  } catch {
    return res.status(502).json({ error: 'Não foi possível verificar o login.' });
  }

  const body = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
  const { mimeType, data, typeHint } = body as { mimeType?: string; data?: string; typeHint?: string };
  const categories: Cat[] = Array.isArray(body.categories) ? body.categories.slice(0, 300) : [];
  if (!mimeType || !ALLOWED_MIME.includes(mimeType) || typeof data !== 'string' || !data) {
    return res.status(400).json({ error: 'Envie uma imagem (JPG, PNG, WebP) ou PDF.' });
  }
  if (data.length > MAX_BASE64) return res.status(413).json({ error: 'Arquivo muito grande (máx. 3 MB).' });

  const catList = categories
    .map((c) => `- id=${c.id} | ${c.name} | tipo=${c.type}${c.subcategories?.length ? ` | subcategorias: ${c.subcategories.join(', ')}` : ''}`)
    .join('\n');

  const prompt = `Você lê comprovantes financeiros (recibos, notas fiscais, cupons, comprovantes de Pix/TED, boletos pagos) para o sistema financeiro de uma igreja (Ministério Nova Vida).
Extraia os dados para um lançamento. Regras:
- Datas em AAAA-MM-DD. Valores em número (ex: 1234.56). Se houver vários valores, use o TOTAL pago.
- "tipo": em geral é "saida" (a igreja pagou). Use "entrada" só se o comprovante mostrar a igreja recebendo dinheiro.${typeHint === 'entrada' || typeHint === 'saida' ? ` O usuário abriu o formulário como "${typeHint}".` : ''}
- Escolha "categoriaId" APENAS entre os ids da lista abaixo, do mesmo tipo (ou tipo=ambas). Se nenhuma servir, deixe vazio.
- Não invente dados: se um campo não aparecer, deixe vazio e cite em "avisos".
Categorias cadastradas:
${catList || '(nenhuma)'}`;

  const started = Date.now();
  const deadline = started + 50_000; // a Vercel encerra a função em 60s
  const call = async (model: string, thinking: boolean) => {
    const generationConfig: any = { temperature: 0.1, responseMimeType: 'application/json', responseSchema: RESPONSE_SCHEMA };
    if (thinking) generationConfig.thinkingConfig = { thinkingLevel: 'low' }; // extração simples: pensar pouco = resposta rápida
    const r = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ inlineData: { mimeType, data } }, { text: prompt }] }],
        generationConfig,
      }),
      signal: AbortSignal.timeout(Math.max(5_000, deadline - Date.now())),
    });
    return { r, j: (await r.json().catch(() => ({}))) as any };
  };

  try {
    // Tenta os modelos em ordem: se o Google aposentar um, passa para o próximo
    let gem!: Response;
    let json: any;
    let usedModel = '';
    for (const model of MODELS) {
      usedModel = model;
      ({ r: gem, j: json } = await call(model, true));
      let msg = String(json?.error?.message || '');
      if (gem.status === 400 && /thinking/i.test(msg)) {
        // modelo que não aceita o ajuste de raciocínio: tenta sem ele
        ({ r: gem, j: json } = await call(model, false));
        msg = String(json?.error?.message || '');
      }
      const retired = gem.status === 404 || /no longer available|not found|not supported/i.test(msg);
      if (gem.ok || !retired) break;
      console.warn('Gemini model unavailable, trying next:', model, msg);
    }
    if (!gem.ok) {
      console.error('Gemini error', usedModel, gem.status, json?.error?.message, `${Date.now() - started}ms`);
      return res.status(502).json({ error: `A IA não conseguiu ler o arquivo (${json?.error?.message || gem.status}).` });
    }
    console.log('scan-receipt ok', usedModel, `${Date.now() - started}ms`);
    const text = json?.candidates?.[0]?.content?.parts?.map((p: any) => p.text || '').join('') || '';
    const result = JSON.parse(text);
    if (result.categoriaId && !categories.some((c) => c.id === result.categoriaId)) result.categoriaId = '';
    return res.status(200).json(result);
  } catch (err: any) {
    const timedOut = err?.name === 'TimeoutError' || err?.name === 'AbortError';
    console.error('scan-receipt failed', err?.name, err?.message, `${Date.now() - started}ms`);
    return res.status(timedOut ? 504 : 500).json({
      error: timedOut
        ? 'A IA demorou demais para responder. Tente de novo ou use uma foto menor/mais nítida.'
        : 'Falha ao processar o comprovante.',
    });
  }
}
