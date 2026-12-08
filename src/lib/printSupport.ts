// Impressão dos relatórios (Balanço, DRE, documentos).
// Os relatórios ficam dentro de janelas com rolagem (position: fixed + overflow), e o navegador
// só imprimia a parte visível na tela — o resto era cortado. Antes de imprimir, copiamos a folha
// (.printable-area) para um contêiner solto no <body>, e o CSS de impressão mostra só essa cópia,
// que flui normalmente por quantas páginas forem necessárias.

const ROOT_ID = 'print-root';

function findSheet(): HTMLElement | null {
  const sheets = Array.from(document.querySelectorAll<HTMLElement>('.printable-area'));
  // a última aberta é a que está por cima
  for (let i = sheets.length - 1; i >= 0; i--) {
    if (sheets[i].getClientRects().length > 0) return sheets[i];
  }
  return null;
}

function cleanup() {
  document.getElementById(ROOT_ID)?.remove();
  document.body.classList.remove('printing-sheet');
}

function prepare() {
  cleanup();
  const sheet = findSheet();
  if (!sheet) return;
  const copy = sheet.cloneNode(true) as HTMLElement;
  copy.removeAttribute('id');
  // canvas não é copiado pelo cloneNode: transforma em imagem
  const src = sheet.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((c, i) => {
    try {
      const img = document.createElement('img');
      img.src = (src[i] as HTMLCanvasElement).toDataURL();
      img.style.width = (src[i] as HTMLCanvasElement).style.width || `${src[i].clientWidth}px`;
      c.replaceWith(img);
    } catch { /* ignora */ }
  });
  const root = document.createElement('div');
  root.id = ROOT_ID;
  root.appendChild(copy);
  document.body.appendChild(root);
  document.body.classList.add('printing-sheet');
}

export function installPrintSupport() {
  window.addEventListener('beforeprint', prepare);
  window.addEventListener('afterprint', cleanup);
  // alguns navegadores não disparam beforeprint no window.print(): garante a cópia antes
  const nativePrint = window.print.bind(window);
  window.print = () => {
    prepare();
    nativePrint();
    // no Chrome o print() bloqueia até fechar o diálogo; nos outros o afterprint limpa
  };
}
