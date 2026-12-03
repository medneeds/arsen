/** C1b/ARS-05 — pacote de regulacao externa (CRLM + AIH + Ficha HMDM). */
import { test } from "node:test";
import assert from "node:assert";
import {
  prefillRegulacao, conferirRegulacao, podeEnviar, conclusaoTexto, exameOuNaoRealizado, dataBR, idadeAnos, sexoCadastro,
  INDICADORES_GRAVIDADE, TIPOS_LEITO, type FontesRegulacao,
} from "../lib/regulacaoExterna.ts";
import { buildPacoteRegulacaoHtml } from "../lib/regulacaoExternaDoc.ts";

const fontes: FontesRegulacao = {
  agora: new Date(2026, 11, 3, 10, 42),
  hospitalNome: "Hospital Municipal Djalma Marques – Socorrão I",
  cnesHospital: null,
  medico: { nome: "Médico Exemplo", crm: "00000", cns: null, cpf: "000.000.000-00" },
  paciente: { nome: "Carlos Exemplo Souza", nascimento: "1974-03-10", sexo: "M", cns: null, cpf: null, nomeMae: "Maria Exemplo", telefone: "(98) 90000-0000", endereco: "Rua Exemplo, 100", comorbidades: "HAS, DM2", prontuario: "000000" },
  internacao: { dataEntrada: "2026-11-22T10:00:00Z", motivo: null, hipotese: "Pneumonia grave com choque séptico\nIRA", historia: null, setor: "Sala Vermelha", precaucao: "Sem precaução", numeroAtendimento: "1" },
  cidPrincipal: "J18.9", cidSecundario: "R57.2",
  dispositivos: [{ id: "iot", label: "IOT", insertedAt: "22/11/2026" }, { id: "svd", label: "SVD", insertedAt: "22/11/2026" }, { id: "avp", label: "AVP", insertedAt: "22/11/2026", removedAt: "23/11/2026" }],
  ssvv: { pas: 102, pad: 58, fc: 118, fr: 22, temp: 38.1, o2: true, consciencia: "unresponsive" },
  prescricao: [
    { nome: "Noradrenalina", categoria: "high_alert" },
    { nome: "Piperacilina + tazobactam", categoria: "antimicrobial", atbInicio: "2026-11-22", atbDias: 7 },
    { nome: "Dipirona", categoria: "medication", status: "suspended" },
  ],
  culturas: [{ data: "2026-11-23", material: "Secreção traqueal", microrganismo: "Klebsiella pneumoniae", perfil: "Sensível a carbapenêmicos", status: "concluido" }, { data: "2026-11-22", material: "Hemocultura", microrganismo: null, perfil: null, status: "pendente" }],
};

test("utilitarios: datas, idade e sexo nunca presumido", () => {
  assert.strictEqual(dataBR("2026-11-22T10:00:00Z"), "22/11/2026");
  assert.strictEqual(dataBR("22/11/2026"), "22/11/2026");
  assert.strictEqual(dataBR("x"), "");
  assert.strictEqual(idadeAnos("1974-03-10", new Date(2026, 11, 3)), "52");
  assert.strictEqual(idadeAnos(null, new Date()), "");
  assert.strictEqual(sexoCadastro("M"), "Masculino");
  assert.strictEqual(sexoCadastro("feminino"), "Feminino");
  assert.strictEqual(sexoCadastro(""), "");
  assert.strictEqual(sexoCadastro("x"), "");
});

test("pre-preenchimento a partir dos dados do Arsen", () => {
  const d = prefillRegulacao("vaga", fontes);
  assert.strictEqual(d.nome, "CARLOS EXEMPLO SOUZA");
  assert.strictEqual(d.idade, "52");
  assert.strictEqual(d.sexo, "Masculino");
  assert.strictEqual(d.admissaoHosp, "22/11/2026");
  assert.strictEqual(d.dataHoraSolicitacao, "03/12/2026 10:42");
  assert.strictEqual(d.motivoInternacao, "Pneumonia grave com choque séptico");
  assert.strictEqual(d.precaucao, "Padrão");
  assert.strictEqual(d.ventilacao, "Ventilação mecânica invasiva"); // TOT em uso prevalece sobre O2
  assert.deepStrictEqual(d.eliminacoes, ["Diurese por SVD"]);
  assert.strictEqual(d.hemodinamica, "Necessita de drogas vasoativas");
  assert.strictEqual(d.dva, "Noradrenalina");
  assert.strictEqual(d.pa, "102x58");
  assert.strictEqual(d.tax, "38,1");
  assert.strictEqual(d.consciencia, "Comatoso");
  assert.deepStrictEqual(d.indicadores, [INDICADORES_GRAVIDADE[0], INDICADORES_GRAVIDADE[1], INDICADORES_GRAVIDADE[3], INDICADORES_GRAVIDADE[6]]);
  assert.strictEqual(d.tipoLeito, TIPOS_LEITO[0]);
  assert.deepStrictEqual(d.ficha.dispositivos.map((x) => [x.tipo, x.fim]), [["TOT", "em uso"], ["SVD", "em uso"], ["AVP", "23/11/2026"]]);
  assert.deepStrictEqual(d.ficha.antimicrobianos, [{ nome: "Piperacilina + tazobactam", inicio: "22/11/2026", fim: "29/11/2026 (previsto)" }]);
  assert.strictEqual(d.ficha.culturas[1].microrganismo, "Em andamento");
  assert.strictEqual(d.aih.cidPrincipal, "J18.9");
  assert.strictEqual(d.aih.docTipo, "CPF");
  assert.strictEqual(d.aih.cns, "");
  assert.strictEqual(d.ficha.diagnostico, "Pneumonia grave com choque séptico · J18.9 / R57.2");
  // sem fontes: nada inventado
  const v = prefillRegulacao("transferencia", { ...fontes, dispositivos: [], ssvv: null, prescricao: [], culturas: [], paciente: { ...fontes.paciente, sexo: null } });
  assert.strictEqual(v.sexo, "");
  assert.strictEqual(v.ventilacao, "");
  assert.strictEqual(v.tipoLeito, "");
  assert.deepStrictEqual(v.indicadores, []);
});

test("conferencia: bloqueia sem itens obrigatorios; CNS e exames ausentes so alertam", () => {
  const d = prefillRegulacao("vaga", fontes);
  assert.strictEqual(podeEnviar(d), false);
  const bloq = conferirRegulacao(d).filter((x) => x.nivel === "bloqueia").map((x) => x.texto);
  assert.ok(bloq.some((x) => x.includes("CRLM 7")));
  assert.ok(bloq.some((x) => x.includes("AIH 28")));
  Object.assign(d, { conclusaoQuadro: "x", conclusaoDestino: "hospital com UTI", prioridade: "Prioridade alta" });
  Object.assign(d.aih, { procedimento: "Tratamento de pneumonias", codigoProcedimento: "03.03.14.015-0" });
  assert.strictEqual(podeEnviar(d), true);
  const at = conferirRegulacao(d).map((x) => x.texto);
  assert.ok(at.some((x) => x.includes("AIH 7: CNS ausente")));
  assert.ok(at.some((x) => x.includes("6.1 Gasometria")));
});

test("conclusao CRLM literal e exame ausente = nao realizado", () => {
  const d = prefillRegulacao("vaga", fontes);
  assert.ok(conclusaoTexto(d).startsWith("Paciente com quadro clínico de —, apresentando sinais de gravidade como —"));
  assert.ok(conclusaoTexto(d).endsWith("visando suporte terapêutico não disponível na unidade atual."));
  assert.strictEqual(exameOuNaoRealizado(" "), "não realizado");
  assert.strictEqual(exameOuNaoRealizado("Cr 2,1"), "Cr 2,1");
});

test("pacote: 5 paginas, codigo, pag n/5, escape e 'nao realizado'", () => {
  const d = prefillRegulacao("vaga", fontes);
  d.sintomas = "<script>x</script>";
  const html = buildPacoteRegulacaoHtml(d, { docCode: "REQ-REG-20261203-1042", emissao: "03/12/2026 10:42", hospitalNome: fontes.hospitalNome });
  assert.strictEqual((html.match(/class="rg-page"/g) ?? []).length, 5);
  for (let p = 1; p <= 5; p++) assert.ok(html.includes(`Pág. ${p}/5`), `pag ${p}`);
  assert.strictEqual((html.match(/REQ-REG-20261203-1042/g) ?? []).length, 6); // titulo + 5 rodapes
  assert.ok(!html.includes("<script>x"));
  assert.ok(html.includes("&lt;script&gt;x"));
  assert.ok(html.includes("não realizado"));
  assert.ok(html.includes("Klebsiella pneumoniae"));
  assert.ok(html.includes("46 · Nome do profissional autorizador"));
});

test("prioridade CRLM -> regulacoes (CHECK eletiva|urgente|emergencia) e solicitacao", async () => {
  const { prioridadeRegulacao, prioridadeSolicitacao } = await import("../lib/regulacaoExterna.ts");
  assert.strictEqual(prioridadeRegulacao("Prioridade alta"), "emergencia");
  assert.strictEqual(prioridadeRegulacao("Prioridade moderada"), "urgente");
  assert.strictEqual(prioridadeRegulacao("Prioridade baixa"), "eletiva");
  assert.strictEqual(prioridadeRegulacao("Cuidados paliativos / terminalidade"), "eletiva");
  assert.strictEqual(prioridadeRegulacao(""), null);
  assert.strictEqual(prioridadeSolicitacao("Prioridade alta"), "urgente");
  assert.strictEqual(prioridadeSolicitacao("Prioridade baixa"), "rotina");
});

test("motivo da internacao: hipotese primeiro; queixa longa vira 1a frase; nome do hospital por extenso", async () => {
  const { primeiraFrase, nomeInstitucional } = await import("../lib/regulacaoExterna.ts");
  const longa = "Paciente com dor lombar há 2 meses. Evoluiu com febre e piora; foi internado. " + "x".repeat(300);
  assert.strictEqual(primeiraFrase(longa), "Paciente com dor lombar há 2 meses.");
  assert.ok(primeiraFrase("y".repeat(300)).length <= 200);
  assert.strictEqual(primeiraFrase(""), "");
  const d = prefillRegulacao("vaga", { ...fontes, hospitalNome: "HMDM", internacao: { ...fontes.internacao, hipotese: null, motivo: longa } });
  assert.strictEqual(d.motivoInternacao, "Paciente com dor lombar há 2 meses.");
  assert.strictEqual(d.unidadeSolicitante, "Hospital Municipal Djalma Marques – Socorrão I");
  assert.strictEqual(nomeInstitucional("Hospital X"), "Hospital X");
});
