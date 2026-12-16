/**
 * Abre o seletor nativo de um input type=date (showPicker). Sem suporte, ou se
 * o navegador recusar (ex.: sem gesto do usuario), so foca o campo.
 * Usado onde o indicador nativo fica espremido e o medico nao acha o
 * calendario (inicio do antibiotico na prescricao e na Guia ATB).
 */
export function abrirCalendarioNativo(input: HTMLInputElement): void {
  try {
    if (typeof input.showPicker === "function") { input.showPicker(); return; }
  } catch { /* cai no foco */ }
  input.focus();
}
