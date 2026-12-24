/**
 * Carga de pacientes do mapa (24/12/2026). Usa a MESMA biblioteca que o
 * usePatients (lib/controleDeVez); o simulador so reproduz o fetchPatients
 * (aplicar dados, aviso, loader, desatualizado). Dados sinteticos.
 * Limite: nao ha teste com DOM aqui (sem jsdom); ver relatorio.
 * Rodar: npx tsx src/tests/carga-pacientes.test.ts
 */
import { test } from "node:test";
import assert from "node:assert";
import { readFileSync } from "node:fs";
import { criarControleDeVez, escopoDe, visaoDoEscopo } from "../lib/controleDeVez.ts";

function simulador() {
  const ctl = criarControleDeVez();
  const e = { dados: null as string | null, avisos: 0, carregando: false, desatualizado: false };
  async function carregar(p: Promise<string>, silent = false) {
    const t = ctl.iniciar(silent);
    if (!silent) e.carregando = true;
    let ok = false; let d: string | undefined;
    try { d = await p; ok = true; } catch { /* falha */ } finally {
      const r = ctl.concluir(t, ok);
      if (r.aplicar && d !== undefined) e.dados = d;
      if (r.avisarErro) e.avisos++;
      if (r.desligarLoader) e.carregando = false;
      if (r.desatualizado !== null) e.desatualizado = r.desatualizado;
    }
  }
  return { ctl, e, carregar };
}
const adiada = <T,>() => { let ok!: (v: T) => void, ko!: (x: unknown) => void; const p = new Promise<T>((a, b) => { ok = a; ko = b; }); return { p, ok, ko }; };
const falha = () => new Error("rede sintetica");

test("hipotese: explicita em voo + silenciosa que falha -> a resposta da explicita NAO e descartada", async () => {
  const { e, carregar } = simulador();
  const exp = adiada<string>(), sil = adiada<string>();
  const a = carregar(exp.p), b = carregar(sil.p, true);
  sil.ko(falha()); await b;
  assert.strictEqual(e.carregando, true, "loader segue: explicita ainda pode entregar");
  assert.strictEqual(e.avisos, 0, "ainda nao e erro");
  exp.ok("mapa"); await a;
  assert.strictEqual(e.dados, "mapa");
  assert.strictEqual(e.carregando, false);
  assert.strictEqual(e.avisos, 0);
});

test("explicita e silenciosa falham -> aviso visivel, loader desliga, nada inventado", async () => {
  const { e, carregar } = simulador();
  const exp = adiada<string>(), sil = adiada<string>();
  const a = carregar(exp.p), b = carregar(sil.p, true);
  sil.ko(falha()); await b; exp.ko(falha()); await a;
  assert.strictEqual(e.avisos, 1);
  assert.strictEqual(e.carregando, false);
  assert.strictEqual(e.dados, null);
});

test("explicita falha primeiro, silenciosa (mais nova) entrega -> sem aviso, com dados", async () => {
  const { e, carregar } = simulador();
  const exp = adiada<string>(), sil = adiada<string>();
  const a = carregar(exp.p), b = carregar(sil.p, true);
  exp.ko(falha()); await a;
  assert.strictEqual(e.avisos, 0, "adiado: a silenciosa ainda pode entregar");
  sil.ok("novo"); await b;
  assert.strictEqual(e.dados, "novo"); assert.strictEqual(e.avisos, 0); assert.strictEqual(e.carregando, false);
});

test("sucesso antigo chegando depois do novo nao sobrescreve", async () => {
  const { e, carregar } = simulador();
  const v = adiada<string>(), n = adiada<string>();
  const a = carregar(v.p, true), b = carregar(n.p, true);
  n.ok("novo"); await b; v.ok("velho"); await a;
  assert.strictEqual(e.dados, "novo");
});

test("sucesso antigo com a mais nova ainda em voo: aplica (melhor que nada) e a nova substitui depois", async () => {
  const { e, carregar } = simulador();
  const v = adiada<string>(), n = adiada<string>();
  const a = carregar(v.p), b = carregar(n.p, true);
  v.ok("t1"); await a;
  assert.strictEqual(e.dados, "t1"); assert.strictEqual(e.carregando, false);
  n.ok("t2"); await b;
  assert.strictEqual(e.dados, "t2");
});

test("falha da mais recente com dados anteriores: mantem dados, sem toast, MARCA desatualizado; sucesso limpa", async () => {
  const { e, carregar } = simulador();
  await carregar(Promise.resolve("t1"));
  await carregar(Promise.reject(falha()), true);
  assert.strictEqual(e.dados, "t1"); assert.strictEqual(e.avisos, 0);
  assert.strictEqual(e.desatualizado, true, "nao apresentar como atual sem aviso");
  await carregar(Promise.resolve("t2"), true);
  assert.strictEqual(e.desatualizado, false); assert.strictEqual(e.dados, "t2");
});

test("falha antiga depois de sucesso mais novo nao marca desatualizado", async () => {
  const { e, carregar } = simulador();
  const v = adiada<string>(), n = adiada<string>();
  const a = carregar(v.p, true), b = carregar(n.p, true);
  n.ok("novo"); await b; v.ko(falha()); await a;
  assert.strictEqual(e.desatualizado, false); assert.strictEqual(e.dados, "novo");
});

test("eventos repetidos: 10 recargas fora de ordem -> vence a mais nova bem-sucedida", async () => {
  const { e, carregar } = simulador();
  const ps = Array.from({ length: 10 }, () => adiada<string>());
  const run = ps.map((x) => carregar(x.p, true));
  for (const i of [3, 9, 0, 7, 1, 8, 2, 5, 4, 6]) { if (i === 9) ps[i].ko(falha()); else ps[i].ok(`r${i}`); await Promise.resolve(); }
  await Promise.all(run);
  assert.strictEqual(e.dados, "r8", "r9 falhou; r8 e a mais nova com sucesso");
  assert.strictEqual(e.desatualizado, false, "a mais nova (r9) falhou, mas r8 chegou depois e e mais nova que o aplicado antes");
});

test("troca de escopo (invalidar) durante requisicoes: nada do escopo anterior aplica, avisa ou mexe no loader", async () => {
  const { ctl, e, carregar } = simulador();
  const v = adiada<string>(); const a = carregar(v.p);
  ctl.invalidar();
  v.ok("setor anterior"); await a;
  assert.strictEqual(e.dados, null); assert.strictEqual(e.avisos, 0);
  assert.strictEqual(e.carregando, true, "loader fica com a carga do novo escopo");
  await carregar(Promise.resolve("setor novo"));
  assert.strictEqual(e.dados, "setor novo"); assert.strictEqual(e.carregando, false);
});

test("desmontagem (invalidar) com falha em voo: sem aviso", async () => {
  const { ctl, e, carregar } = simulador();
  const v = adiada<string>(); const a = carregar(v.p);
  ctl.invalidar(); v.ko(falha()); await a;
  assert.strictEqual(e.avisos, 0);
});

test("barreira de render: lista de outro escopo nunca e devolvida; carregando ate o escopo bater", () => {
  const A = escopoDe("h1", undefined, "blue"), B = escopoDe("h1", undefined, "yellow"), H2 = escopoDe("h2", undefined, "blue");
  assert.notStrictEqual(A, B); assert.notStrictEqual(A, H2);
  assert.deepStrictEqual(visaoDoEscopo(["p1"], A, B, false, true), { lista: [], carregando: true, mesmoEscopo: false }, "1o render apos trocar setor");
  assert.deepStrictEqual(visaoDoEscopo(["p1"], A, H2, false, true).lista, [], "troca de hospital");
  assert.deepStrictEqual(visaoDoEscopo(["p1"], null, A, false, true).lista, [], "nada carregado ainda");
  assert.deepStrictEqual(visaoDoEscopo(["p1"], A, A, false, true), { lista: ["p1"], carregando: false, mesmoEscopo: true });
  assert.strictEqual(escopoDe(null, undefined, "blue"), "");
  assert.strictEqual(visaoDoEscopo([], null, "", false, false).carregando, false, "carregar:false nunca fica carregando");
});

test("escopo inclui estado e usuario: trocar de conta sem desmontar nao reaproveita a lista", () => {
  const u1 = escopoDe("h1", undefined, "blue", { estadoId: "ma", usuarioId: "u1" });
  const u2 = escopoDe("h1", undefined, "blue", { estadoId: "ma", usuarioId: "u2" });
  const e2 = escopoDe("h1", undefined, "blue", { estadoId: "pi", usuarioId: "u1" });
  assert.notStrictEqual(u1, u2); assert.notStrictEqual(u1, e2);
  assert.deepStrictEqual(visaoDoEscopo(["p"], u1, u2, false, true).lista, []);
});

test("troca rapida A -> B -> A: resposta de A antiga (invalidada) e de B nao aplicam; so a nova carga de A", async () => {
  const { ctl, e, carregar } = simulador();
  const a1 = adiada<string>(); const pa1 = carregar(a1.p);          // A
  ctl.invalidar(); const b = adiada<string>(); const pb = carregar(b.p); // -> B
  ctl.invalidar(); const a2 = adiada<string>(); const pa2 = carregar(a2.p); // -> A de novo
  b.ok("B"); await pb; a1.ok("A-antiga"); await pa1;
  assert.strictEqual(e.dados, null, "nem B nem a carga A invalidada");
  assert.strictEqual(e.carregando, true);
  a2.ok("A-nova"); await pa2;
  assert.strictEqual(e.dados, "A-nova"); assert.strictEqual(e.carregando, false);
});

test("A -> B -> A na barreira: dados de A (mesmo escopo) voltam visiveis, nunca os de B", () => {
  const A = escopoDe("h1", undefined, "blue"), B = escopoDe("h1", undefined, "yellow");
  assert.deepStrictEqual(visaoDoEscopo(["leitoA"], A, B, true, true).lista, [], "em B, lista de A escondida");
  assert.deepStrictEqual(visaoDoEscopo(["leitoA"], A, A, true, true), { lista: ["leitoA"], carregando: true, mesmoEscopo: true }, "de volta em A: lista de A + carregando (recarga em curso)");
});

test("mudanca de carregar: false nunca carrega nem fica carregando; true volta a exigir escopo", () => {
  const A = escopoDe("h1", undefined, "blue");
  assert.deepStrictEqual(visaoDoEscopo([], null, A, true, false), { lista: [], carregando: false, mesmoEscopo: true });
  assert.strictEqual(visaoDoEscopo([], null, A, false, true).carregando, true);
});

test("ligacao: hook aplica pela biblioteca, barreira no retorno, aviso nas duas telas, dialogos sem carga", () => {
  const h = readFileSync(new URL("../hooks/usePatients.ts", import.meta.url), "utf8");
  for (const t of ["controle.iniciar(!!opts?.silent)", "controle.concluir(ticket, ok)", "if (r.aplicar && dados)", "if (r.avisarErro)", "if (r.desligarLoader) setIsLoading(false);", "controleDeVez.invalidar();", "visaoDoEscopo(patients, escopoDados, escopoDe(currentHospital?.id, department, sector, { estadoId: currentState?.id, usuarioId: user?.id }), isLoading, carregar)", "carregar, user?.id]);", "patients: visao.lista,", "isLoading: visao.carregando,", "} else if (r.avisarErro && escopoDadosRef.current !== escopoDaCarga) {", "escopoDadosRef.current = escopoDaCarga;"])
    assert.ok(h.includes(t), t);
  for (const f of ["Index", "PainelClinicoPage"]) {
    const p = readFileSync(new URL(`../pages/${f}.tsx`, import.meta.url), "utf8");
    assert.ok(p.includes("<AvisoDadosDesatualizados ativo={dadosDesatualizados}"), f);
  }
  for (const f of ["RequestUtiAllocationDialog", "RequestNewAllocationDialog"])
    assert.ok(readFileSync(new URL(`../components/${f}.tsx`, import.meta.url), "utf8").includes("{ carregar: false }"), f);
});
