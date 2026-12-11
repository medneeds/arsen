/**
 * Layout das impressoes compactas em 2 vias (A4 paisagem, uma via por metade).
 *
 * Fonte unica para a requisicao laboratorial compacta e a solicitacao de cultura
 * em duas vias. Cada via ocupa a altura inteira da folha: o conteudo fica no topo,
 * a area .via-grow absorve o espaco livre e o rodape (.via-foot: coleta/recebimento
 * e assinatura) fica ancorado no pe da via, alinhado entre as duas metades.
 *
 * Altura util da folha: 210mm - 2 x 6mm de margem = 198mm. O minimo de 190mm deixa
 * folga para arredondamento do navegador sem empurrar a via para uma segunda pagina.
 * Se o conteudo passar disso (muitos itens), a via cresce como antes.
 */
export const DUO_PAGE_STYLES = `
  .duo { display:grid; grid-template-columns: 1fr 6pt 1fr; gap:0; align-items:stretch; min-height:190mm; }
  .duo .cut-line { border-left: 1pt dashed #64748b; margin: 0 3pt; }
  .duo .via { padding: 0 5pt; display:flex; flex-direction:column; }
  .duo .via-tag { font-size:7.5pt; font-weight:700; color:#0054A6; text-transform:uppercase; letter-spacing:0.5pt; margin-bottom:3pt; text-align:right; }
  .duo .via-grow { flex:1 1 auto; display:flex; flex-direction:column; min-height:18mm; margin-top:6pt; }
  .duo .via-foot { margin-top:6pt; }

  /* Area livre pautada (observacoes do laboratorio / setor) */
  .duo .obs-box { flex:1 1 auto; border:0.75pt solid #94a3b8; border-radius:2pt; padding:3pt 6pt; display:flex; flex-direction:column; }
  .duo .obs-label { font-size:7pt; font-weight:700; text-transform:uppercase; letter-spacing:0.3pt; color:#475569; margin-bottom:2pt; }
  .duo .obs-lines { flex:1 1 auto; background-image: repeating-linear-gradient(to bottom, transparent 0, transparent 17pt, #cbd5e1 17pt, #cbd5e1 17.6pt); }

  /* Coleta / recebimento */
  .duo table.duo-reg { width:100%; border-collapse:collapse; font-size:8pt; margin-bottom:4pt; }
  .duo table.duo-reg th, .duo table.duo-reg td { border:0.75pt solid #1e293b; padding:5pt 6pt; color:#0a1628; text-align:left; vertical-align:bottom; }
  .duo table.duo-reg th { width:24%; font-weight:600; background:#f8fafc; white-space:nowrap; }

  body.duo-mode > .nz-header,
  body.duo-mode > .nz-doc-bar,
  body.duo-mode > h1.nz-title,
  body.duo-mode > .nz-subtitle,
  body.duo-mode > .nz-footer { display:none !important; }
  body.duo-mode { margin:0 !important; }

  @media print {
    .duo { page-break-inside: avoid; break-inside: avoid; }
    .duo .via { page-break-inside: avoid; break-inside: avoid; }
    @page { size: A4 landscape; margin: 6mm 8mm; }
  }
`;

/** Area pautada que ocupa o espaco livre da via. */
export const duoObsBoxHtml = (label = "Observações") =>
  `<div class="obs-box"><div class="obs-label">${label}</div><div class="obs-lines"></div></div>`;

/** Linha de registro manual (coleta ou recebimento): data, hora e responsavel. */
export const duoRegistroHtml = (titulo: string) => `
  <table class="duo-reg"><tbody>
    <tr><th>${titulo}</th><td>Data: ____/____/______ &nbsp; Hora: ____:____</td></tr>
    <tr><th>Responsável</th><td>&nbsp;</td></tr>
  </tbody></table>`;

/**
 * Ajuste de densidade: a via nasce no tamanho proporcional a meia folha. Se o
 * conteudo nao couber na altura util (muitos exames, justificativa longa), reduz a
 * escala da via em passos ate caber, com piso de 60% — antes da janela imprimir
 * (o print dispara 350ms apos o onload). A medicao e feita com a largura real da
 * folha (281mm), nao a da janela, para a quebra de linha ser a mesma do papel.
 * Sem JS ou em erro, o impresso sai no tamanho normal e pode ir a 2 paginas.
 */
export const DUO_FIT_SCRIPT = `<script>(function(){
  function fit(){
    try {
      var duo = document.querySelector('.duo'); if (!duo) return;
      var vias = duo.querySelectorAll('.via');
      var mm = 96 / 25.4, limite = 190 * mm;
      duo.style.width = '281mm'; duo.style.minHeight = '0';
      var z = 1;
      while (duo.offsetHeight > limite && z > 0.6) {
        z = Math.round((z - 0.05) * 100) / 100;
        for (var i = 0; i < vias.length; i++) vias[i].style.zoom = String(z);
      }
      duo.style.width = ''; duo.style.minHeight = '';
    } catch (e) {}
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', fit); else fit();
})();</script>`;
