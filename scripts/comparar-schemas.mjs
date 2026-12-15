#!/usr/bin/env node
/**
 * Compara o schema `public` de dois bancos Supabase (teste x producao) pelo
 * endpoint pg-meta (POST https://<host>/pg/query). SO LEITURA.
 *
 * Por que existe: o banco nao tem registro de migrations aplicadas, e teste e
 * producao ja divergiram nos dois sentidos (migration no git nunca aplicada;
 * funcao criada direto no banco). Rodar antes de cada promocao staging -> main.
 *
 * Uso (no ambiente "arsen", onde o proxy injeta a apikey de cada host):
 *   node scripts/comparar-schemas.mjs api.arsen.com.br supabase.arsen.com.br
 *   node scripts/comparar-schemas.mjs api.arsen.com.br --salvar snap-teste.json
 *   node scripts/comparar-schemas.mjs snap-teste.json supabase.arsen.com.br
 * Um argumento terminado em .json e lido como foto salva antes.
 * Sai com codigo 1 se houver diferenca.
 *
 * Nunca traz dado de paciente: so catalogo (nomes, tipos, hashes de definicao).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

const CONSULTAS = {
  colunas: `select table_name||'.'||column_name as k,
      data_type||'|'||coalesce(udt_name,'')||'|'||is_nullable||'|'||coalesce(column_default,'') as v
    from information_schema.columns where table_schema='public'`,
  funcoes: `select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' as k,
      md5(pg_get_functiondef(p.oid)) as v
    from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind in ('f','p')`,
  politicas: `select c.relname||'.'||pol.polname as k,
      pol.polcmd::text||'|'||md5(coalesce(pg_get_expr(pol.polqual,pol.polrelid),'')||'#'||coalesce(pg_get_expr(pol.polwithcheck,pol.polrelid),''))||'|'||pol.polroles::regrole[]::text as v
    from pg_policy pol join pg_class c on c.oid=pol.polrelid join pg_namespace n on n.oid=c.relnamespace where n.nspname='public'`,
  rls: `select c.relname as k, c.relrowsecurity::text as v
    from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r'`,
  gatilhos: `select c.relname||'.'||t.tgname as k, md5(pg_get_triggerdef(t.oid)) as v
    from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace
    where n.nspname='public' and not t.tgisinternal`,
  enums: `select t.typname as k, string_agg(e.enumlabel, ',' order by e.enumsortorder) as v
    from pg_type t join pg_enum e on e.enumtypid=t.oid join pg_namespace n on n.oid=t.typnamespace
    where n.nspname='public' group by t.typname`,
  indices: `select indexname as k, md5(indexdef) as v from pg_indexes where schemaname='public'`,
};

// curl em vez de fetch: respeita HTTPS_PROXY, por onde o ambiente injeta a apikey.
function consultar(host, sql) {
  const corpo = execFileSync(
    "curl",
    ["-sS", "--max-time", "60", "-X", "POST", `https://${host}/pg/query`,
      "-H", "content-type: application/json", "--data-binary", "@-", "-w", "\n%{http_code}"],
    { input: JSON.stringify({ query: sql }), encoding: "utf8", maxBuffer: 64 * 1024 * 1024 },
  );
  const i = corpo.lastIndexOf("\n");
  const status = corpo.slice(i + 1).trim();
  const texto = corpo.slice(0, i);
  if (status !== "200") throw new Error(`${host}: HTTP ${status} ${texto.slice(0, 200)}`);
  const dados = JSON.parse(texto);
  if (!Array.isArray(dados)) throw new Error(`${host}: resposta inesperada ${texto.slice(0, 200)}`);
  return Object.fromEntries(dados.map((l) => [l.k, l.v]));
}

async function foto(origem) {
  if (origem.endsWith(".json")) return JSON.parse(readFileSync(origem, "utf8"));
  const out = { origem, tiradaEm: new Date().toISOString() };
  for (const [nome, sql] of Object.entries(CONSULTAS)) out[nome] = consultar(origem, sql);
  return out;
}

function comparar(a, b) {
  let diferencas = 0;
  for (const nome of Object.keys(CONSULTAS)) {
    const A = a[nome] || {};
    const B = b[nome] || {};
    const so_a = Object.keys(A).filter((k) => !(k in B)).sort();
    const so_b = Object.keys(B).filter((k) => !(k in A)).sort();
    const difere = Object.keys(A).filter((k) => k in B && A[k] !== B[k]).sort();
    if (!so_a.length && !so_b.length && !difere.length) continue;
    console.log(`\n== ${nome} ==`);
    for (const k of so_a) console.log(`  so em ${a.origem}: ${k}`);
    for (const k of so_b) console.log(`  so em ${b.origem}: ${k}`);
    for (const k of difere) console.log(`  diferente: ${k}`);
    diferencas += so_a.length + so_b.length + difere.length;
  }
  return diferencas;
}

const args = process.argv.slice(2);
const iSalvar = args.indexOf("--salvar");
if (iSalvar >= 0) {
  const destino = args[iSalvar + 1];
  const f = await foto(args[0]);
  writeFileSync(destino, JSON.stringify(f, null, 1));
  const resumo = Object.keys(CONSULTAS).map((n) => `${n}=${Object.keys(f[n]).length}`).join(" ");
  console.log(`Foto de ${args[0]} salva em ${destino}: ${resumo}`);
  process.exit(0);
}
if (args.length !== 2) {
  console.error("uso: node scripts/comparar-schemas.mjs <hostA|fotoA.json> <hostB|fotoB.json>  |  <host> --salvar <arquivo.json>");
  process.exit(2);
}
const [fa, fb] = await Promise.all([foto(args[0]), foto(args[1])]);
const n = comparar(fa, fb);
console.log(n ? `\n${n} diferenca(s) entre ${fa.origem} e ${fb.origem}.` : `\nSchemas iguais (${fa.origem} = ${fb.origem}).`);
process.exit(n ? 1 : 0);
