/**
 * Fila de pareceres por especialidade e resposta no sistema (dados ficticios).
 */
import {
  especialidadesDoPedido,
  respostasDoPedido,
  aplicarResposta,
  pendentesParaMim,
  pedidoNaMinhaFila,
  ordenarFila,
  textoConsolidado,
  chaveEspecialidade,
  type PedidoParecer,
} from "../lib/parecerResposta.ts";

let passed = 0;
let failed = 0;
function ok(label: string, cond: boolean, detail?: unknown) {
  if (cond) { console.log(`  ✅ ${label}`); passed++; }
  else { console.error(`  ❌ ${label}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`); failed++; }
}

const AGORA = new Date("2026-12-11T12:00:00Z");
const ha = (dias: number) => new Date(AGORA.getTime() - dias * 86400000).toISOString();
const autor = { por_id: "p1", por_nome: "Dra. Teste", por_conselho: "1234", em: "2026-12-11T10:30:00Z" };

console.log("\n── especialidades do pedido ──");
const esp = especialidadesDoPedido([{ name: "ENDOSCOPIA" }, { name: "Endoscopia Digestiva Alta" }, { name: "Neurocirugia" }, { name: "" }, null]);
ok("dedup por chave canonica (2 endoscopias viram 1)", esp.length === 2, esp);
ok("canoniza Neurocirugia", esp[1]?.canonica === "Neurocirurgia");
ok("itens nao-array", especialidadesDoPedido(null).length === 0);
const desconhecida = especialidadesDoPedido([{ name: "Comissão Nova X" }]);
ok("grafia desconhecida vira chave normalizada", desconhecida[0]?.canonica === null && desconhecida[0]?.chave === "comissao nova x");

console.log("\n── resposta de uma especialidade ──");
const unico = { itens: [{ name: "Nefrologia" }], resultado_dados: null };
const r1 = aplicarResposta(unico, "Nefrologia", { ...autor, texto: "  Ajustar dose. Sem dialise.  " });
ok("pedido de 1 especialidade conclui", r1.status === "concluido" && r1.completo);
ok("texto aparado", (r1.resultado_dados.pareceres as Record<string, { texto: string }>).Nefrologia.texto === "Ajustar dose. Sem dialise.");
ok("consolidado traz especialidade e autoria", (r1.resultado_texto || "").startsWith("Nefrologia (Dra. Teste · CRM 1234"), r1.resultado_texto);

console.log("\n── pedido com duas especialidades ──");
const duplo = { itens: [{ name: "Neurologia" }, { name: "Cardiologia" }], resultado_dados: { apac: { x: 1 } } };
const r2 = aplicarResposta(duplo, "Cardiologia", { ...autor, texto: "Eco sem alteracoes." });
ok("so uma respondeu: em_andamento", r2.status === "em_andamento" && !r2.completo);
ok("preserva outras chaves de resultado_dados (apac)", (r2.resultado_dados as { apac?: unknown }).apac !== undefined);
ok("neurologia continua pendente para neurologista", pendentesParaMim({ ...duplo, resultado_dados: r2.resultado_dados }, ["Neurologia"]).length === 1);
ok("cardiologia ja nao e pendente para cardiologista", pendentesParaMim({ ...duplo, resultado_dados: r2.resultado_dados }, ["Cardiologia"]).length === 0);
const r3 = aplicarResposta({ ...duplo, resultado_dados: r2.resultado_dados }, "Neurologia", { ...autor, por_nome: "Dr. Neuro", texto: "Sem deficit focal." });
ok("segunda resposta conclui", r3.status === "concluido");
ok("segunda resposta preserva a primeira", Object.keys(respostasDoPedido(r3.resultado_dados)).length === 2);
ok("consolidado na ordem do pedido (Neurologia antes)", (r3.resultado_texto || "").indexOf("Neurologia") < (r3.resultado_texto || "").indexOf("Cardiologia"));

console.log("\n── erros ──");
let erro1 = ""; try { aplicarResposta(unico, "Urologia", { ...autor, texto: "x" }); } catch (e) { erro1 = (e as Error).message; }
ok("especialidade fora do pedido e recusada", erro1.includes("não consta"));
let erro2 = ""; try { aplicarResposta(unico, "Nefrologia", { ...autor, texto: "   " }); } catch (e) { erro2 = (e as Error).message; }
ok("texto vazio e recusado", erro2.includes("Escreva"));
ok("resposta sem texto no banco e ignorada", Object.keys(respostasDoPedido({ pareceres: { X: { texto: "", em: "x" } } })).length === 0);

console.log("\n── fila ──");
const base: PedidoParecer = { id: "a", itens: [{ name: "ENDOSCOPIA" }], status: "pendente", prioridade: "rotina", criado_em: ha(1), resultado_dados: null };
ok("pedido recente com grafia antiga entra na fila de Endoscopia Digestiva", pedidoNaMinhaFila(base, ["Endoscopia Digestiva"], AGORA));
ok("fora da janela de 7 dias nao entra", !pedidoNaMinhaFila({ ...base, criado_em: ha(8) }, ["Endoscopia Digestiva"], AGORA));
ok("exatamente no limite de 7 dias entra", pedidoNaMinhaFila({ ...base, criado_em: ha(7) }, ["Endoscopia Digestiva"], AGORA));
ok("concluido nao entra", !pedidoNaMinhaFila({ ...base, status: "concluido" }, ["Endoscopia Digestiva"], AGORA));
ok("cancelado nao entra", !pedidoNaMinhaFila({ ...base, status: "cancelado" }, ["Endoscopia Digestiva"], AGORA));
ok("outra especialidade nao ve", !pedidoNaMinhaFila(base, ["Gastroenterologia"], AGORA));
ok("sem especialidade cadastrada nao ve nada", !pedidoNaMinhaFila(base, [], AGORA));
ok("data invalida nao entra", !pedidoNaMinhaFila({ ...base, criado_em: "lixo" }, ["Endoscopia Digestiva"], AGORA));
ok("Fonoaudiologia: pedido 'fono' entra para fono", pedidoNaMinhaFila({ ...base, itens: [{ name: "Fonoaudiologia" }] }, ["Fonoaudiologia"], AGORA));
ok("chave da especialidade cadastrada tambem e canonizada", chaveEspecialidade("ortopedia") === "Ortopedia e Traumatologia");

const ord = ordenarFila([
  { prioridade: "rotina", criado_em: ha(3) },
  { prioridade: "urgente", criado_em: ha(1) },
  { prioridade: "rotina", criado_em: ha(5) },
  { prioridade: "urgente", criado_em: ha(2) },
]);
ok("urgentes primeiro, mais antigos primeiro", ord.map((p) => p.criado_em).join() === [ha(2), ha(1), ha(5), ha(3)].join());
ok("consolidado vazio sem respostas", textoConsolidado([{ name: "Urologia" }], {}) === null);

console.log(`\n${passed} passaram, ${failed} falharam`);
if (failed > 0) process.exit(1);
