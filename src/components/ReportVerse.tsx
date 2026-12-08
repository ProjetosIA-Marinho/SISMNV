// Versículo exibido no canto superior direito dos relatórios impressos.
export const REPORT_VERSE_TEXT =
  'Queremos evitar que alguém nos critique quanto ao nosso modo de administrar essa generosa oferta, pois estamos tendo o cuidado de fazer o que é correto, não apenas aos olhos do Senhor, mas também aos olhos dos homens.';
export const REPORT_VERSE_REF = '2 Coríntios 8:20-21';

export default function ReportVerse() {
  return (
    <div className="ml-auto self-start shrink-0 w-[260px] max-w-[38%] border-l-2 border-indigo-900/70 pl-3 text-left">
      <p className="text-[9.5px] leading-snug italic text-zinc-700">
        “{REPORT_VERSE_TEXT}”
      </p>
      <p className="mt-1 text-right text-[9px] font-bold uppercase tracking-wide text-indigo-900">
        {REPORT_VERSE_REF}
      </p>
    </div>
  );
}
