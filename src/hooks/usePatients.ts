// @ts-ignore - React module/types are resolved by the app build environment
import { useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Patient, SectorType, isSectorType } from "@/types/patient";
import { useToast } from "@/hooks/use-toast";
import { conferirEscritaSecundaria } from "@/lib/escritaSecundaria";
import { Department } from "@/contexts/DepartmentContext";
import { useHospital } from "@/contexts/HospitalContext";
import { useAuth } from "@/contexts/AuthContext";
import { isExtraBed } from "@/utils/bedNaming";
import { formatAge } from "@/lib/patientAge";
import { normalizePatientName } from "@/utils/normalizePatientName";
import { resolveSectorCode, bedBelongsToSector } from "@/config/sectorCoverage";
import { ADMISSION_STATUS } from "@/lib/admissionStatus";
import { fetchPendingInternalTransferInternacaoIds, fetchLatestSectorEntryByInternacao } from "@/lib/internalTransfer";
import { sectorRequiresSaps } from "@/lib/sectorComplexity";
import { pruneStaleDonePendencies } from "@/lib/pendencyMarker";
import { criarControleDeVez, escopoDe, visaoDoEscopo } from "@/lib/controleDeVez";

export const GHOST_PREFIXES = ['ARQ-', 'ARCHIVED-', '_GHOST_'];

/** Leito residual/arquivado que nunca deve aparecer em listas ou mapas.
 *  (A policy RLS "Ghost beds hidden from clients" já os esconde no banco;
 *  este helper é defesa em profundidade para dados em cache.) */
export const isGhostBed = (bedNumber?: string | null) => {
  const bn = (bedNumber || '').toUpperCase();
  return GHOST_PREFIXES.some(prefix => bn.startsWith(prefix));
};

// MIGRAÇÃO: campos multilinha do modelo antigo eram texto separado por '\n'.
// As colunas equivalentes em `internacoes` mantêm o mesmo formato.
const splitLines = (value?: string | null): string[] =>
  value ? value.split('\n').filter(Boolean) : [];

/**
 * `carregar: false` (24/12/2026): para quem so usa as mutacoes (createPatient)
 * — os dialogos de alocacao ficam montados fechados no mapa e cada um fazia a
 * carga do hospital inteiro (6 requisicoes) + canal de realtime, disputando as
 * conexoes com a carga do proprio mapa; uma falha nessa carga invisivel ainda
 * estourava "Erro ao carregar pacientes" com o mapa certo na tela.
 */
export function usePatients(department?: Department, sector?: string, opcoes?: { carregar?: boolean }) {
  const carregar = opcoes?.carregar !== false;
  const [patients, setPatients] = useState<Patient[]>([]);
  const [isLoading, setIsLoading] = useState(carregar);
  const vezRef = useRef(criarControleDeVez());
  // Escopo em que `patients` foi carregado + aviso de dados possivelmente velhos.
  const [escopoDados, setEscopoDados] = useState<string | null>(null);
  const escopoDadosRef = useRef<string | null>(null);
  const [desatualizadoDesde, setDesatualizadoDesde] = useState<Date | null>(null);
  const [atualizadoEm, setAtualizadoEm] = useState<Date | null>(null);
  const { toast } = useToast();
  const { currentState, currentHospital } = useHospital();
  const { user } = useAuth();

  // MIGRAÇÃO (profissionais.id ≠ auth.uid): resolve o id do profissional a
  // partir do user_id do Auth, necessário para colunas *_por (FK profissionais).
  const resolveProfissionalId = async (userId?: string | null): Promise<string | null> => {
    if (!userId) return null;
    const { data } = await supabase
      .from('profissionais')
      .select('id')
      .eq('user_id', userId)
      .maybeSingle();
    return (data as any)?.id ?? null;
  };

  // MIGRAÇÃO central: o "paciente" do mapa de leitos é, na prática, o cruzamento
  // leito × internação ativa. Cada leito do hospital vira UMA entrada Patient
  // (ocupada, se houver internação com data_alta IS NULL; senão, vaga).
  const mapLeitoToPatient = (leito: any): Patient => {
    const setor = leito?.setor ?? null;
    const internacoes: any[] = Array.isArray(leito?.internacoes) ? leito.internacoes : [];
    // Internação ativa = data_alta ainda nula (seleção em JS para não depender de
    // filtro em recurso aninhado).
    const active = internacoes.find((i) => i && i.data_alta == null) ?? null;
    const pac = active?.paciente ?? null;

    // MIGRAÇÃO: Patient.sector é SectorType (código, ex.: "blue"). O nome real do
    // setor ("UCI 1") vive em setores.nome; resolvemos o código canônico a partir
    // dele (resolveSectorCode). Caímos para tipo/nome só quando já forem um
    // SectorType válido. (setores.tipo aqui é clinico/cirurgico, não o código.)
    const sectorCode = (resolveSectorCode(setor?.nome)
      ?? (isSectorType(setor?.tipo)
        ? setor.tipo
        : (isSectorType(setor?.nome) ? setor.nome : setor?.tipo))) as SectorType;

    return {
      id: active ? active.id : leito.id, // ocupado → internacoes.id; vago → leitos.id
      bedNumber: leito.numero,
      name: pac ? (pac.nome_social || pac.nome_completo || '') : '',
      prontuario: (pac as { prontuario?: string | null } | null)?.prontuario ?? null,
      birthDate: pac?.data_nascimento ?? null,
      registryId: pac?.id ?? null, // MIGRAÇÃO: registryId aponta para pacientes.id (patient_registry morto)
      age: formatAge(pac?.data_nascimento) || '',
      sector: sectorCode,
      sectorName: setor?.nome ?? undefined, // MIGRAÇÃO: nome real do setor (filtro do mapa por setor do banco)
      diagnoses: splitLines(active?.hipotese_diagnostica),
      medicalHistory: splitLines(active?.historia_clinica),
      relevantExams: splitLines(active?.exames_relevantes),
      // Concluidas em dia anterior somem (regra do dia seguinte, ver pendencyMarker).
      pendencies: pruneStaleDonePendencies(splitLines(active?.pendencias)),
      // Plano Terapeutico: fonte canonica e conduta_inicial (o que a Evolucao
      // grava/le). O antigo utiDailyConducts era hardcoded [] — sempre vazio.
      therapeuticPlan: splitLines(active?.conduta_inicial),
      highlightedPendencies: [], // MIGRAÇÃO: sem coluna de destaques no schema novo
      highlightedDiagnoses: [], // MIGRAÇÃO: idem
      highlightedMedicalHistory: [], // MIGRAÇÃO: idem
      highlightedConducts: [], // MIGRAÇÃO: idem
      schedule: splitLines(active?.agenda),
      admissionHistory: '', // MIGRAÇÃO: sem coluna equivalente → default vazio
      admissionDate: active?.data_entrada || '',
      medicalResponsibility: undefined, // MIGRAÇÃO: sem coluna equivalente
      displayOrder: 0, // MIGRAÇÃO: sem coluna display_order no schema novo
      createdBy: undefined, // MIGRAÇÃO: internacoes.registrado_por é profissionais.id, não user_id → não exposto como createdBy
      internmentStatus: (active?.status as Patient['internmentStatus']) ?? null,
      internmentNotes: null, // MIGRAÇÃO: sem coluna equivalente
      isDoorPatient: false, // MIGRAÇÃO: sem coluna equivalente
      allocationStatus: null, // MIGRAÇÃO: sem coluna equivalente
      // MIGRAÇÃO: bloco uti_* inteiro sem colunas no schema novo → default vazio.
      // Exceção: previsão de alta agora tem coluna própria (internacoes.previsao_alta).
      utiAdmissionDate: active?.data_admissao_uti ? [active.data_admissao_uti] : [],
      utiDischargePrediction: active?.previsao_alta ? [active.previsao_alta] : [],
      hospitalDischargePrediction: active?.previsao_alta_hospitalar ?? '',
      isPalliative: active?.paliativo === true,
      isolationPrecautions: active?.precaucao_isolamento ?? '',
      utiAllergies: [],
      utiAdmissionReason: [],
      utiCurrentStatus: [],
      utiDevices: [],
      utiCulturesAntibiotics: [],
      utiSpecialties: [],
      utiOriginSector: [],
      utiDailyConducts: [],
      psmStatus: null, // MIGRAÇÃO: sem coluna equivalente
      clinicalStatus: active ? 'regular' : null, // MIGRAÇÃO: sem coluna → default "regular" (spec)
      isVacant: !active,
      admissionStatus: undefined, // MIGRAÇÃO: sem coluna equivalente
      admittedAt: active?.data_entrada ?? null,
    };
  };

  const fetchPatients = async (opts?: { silent?: boolean }) => {
    if (!carregar) return;
    // Cargas sobrepostas (inicial, realtime, refetch) coordenadas em
    // lib/controleDeVez: dados da mais nova bem-sucedida, aviso se a carga
    // explicita ficou sem dados, loader enquanto houver explicita pendente.
    const controle = vezRef.current;
    const ticket = controle.iniciar(!!opts?.silent);
    const escopoDaCarga = escopoDe(currentHospital?.id, department, sector, { estadoId: currentState?.id, usuarioId: user?.id });
    let ok = false;
    let dados: Patient[] | undefined;
    let falha: unknown = null;
    // Loader visivel so na carga inicial / troca de setor. As atualizacoes de
    // realtime passam `silent` para nao piscar o loader do mapa a cada evento.
    if (!opts?.silent) setIsLoading(true);
    try {
      if (!currentHospital || !currentState) {
        ok = true; // sem contexto ainda: nada a carregar, nao e erro
        return;
      }

      // Tarja de transferencia interna sinalizada: internacoes.status NAO guarda
      // "pendente" (CHECK colapsa em "ativa"), entao o estado vive so em
      // logs_auditoria. Disparamos a leitura em PARALELO com a query de leitos
      // (mesma fonte da fila) para nao somar latencia na troca de setor.
      const pendingTransferPromise = fetchPendingInternalTransferInternacaoIds()
        .catch(() => new Set<string>());
      // TPS: entrada no setor atual por internacao (ultimo conclusao_transferencia_interna).
      // Em paralelo, mesma fonte — sem somar latencia.
      const sectorEntryPromise = fetchLatestSectorEntryByInternacao()
        .catch(() => new Map<string, string>());
      // Tarja de SAIDA (obito/alta) tambem a partir do doc em `altas` — MESMA
      // fonte da cockpit. Antes o mapa/painel derivavam so de internacoes.status;
      // quando o status nao virava 'obito'/'alta' (dado antigo, ou escrita que
      // nao pegou), a cockpit mostrava o desfecho e o mapa ficava cego. Doc
      // SUSPENSO (conteudo.suspended) nao vale; evento mais recente por
      // internacao vence.
      const exitDocsPromise = (async () => {
        const out = new Map<string, "death" | "discharge">();
        const { data } = await supabase
          .from("altas")
          .select("internacao_id, tipo, conteudo, data_hora")
          .in("tipo", ["obito", "alta_hospitalar", "alta_a_pedido"])
          .order("data_hora", { ascending: false })
          .limit(1000);
        const seen = new Set<string>();
        for (const d of (data ?? []) as { internacao_id: string | null; tipo: string; conteudo: { suspended?: boolean } | null }[]) {
          const id = d.internacao_id;
          if (!id || seen.has(id)) continue;
          seen.add(id); // primeiro visto = mais recente (order desc)
          if ((d.conteudo ?? {}).suspended) continue; // doc suspenso nao vale
          out.set(id, d.tipo === "obito" ? "death" : "discharge");
        }
        return out;
      })().catch(() => new Map<string, "death" | "discharge">());

      // Bed map = leitos do hospital (via setores → alas → hospitais), cada um
      // com sua internação ativa (data_alta IS NULL), se houver.
      // (cast por causa do filtro em caminho aninhado — padrão do projeto.)
      // WATCHDOG + AUTO-RETRY da query-portao (a que destrava isLoading). No cold
      // load (abrir /painel-clinico direto, sem aquecer o mapa antes), o fan-out de
      // requisicoes contra o gateway HTTP/1.1 (~6 conexoes, ~1s/req) podia starvar
      // ESTA query; como isLoading so vira false no finally e nasce true, a resposta
      // que nao chegava deixava o PageLoader eterno (so o F5 resolvia). Agora cada
      // tentativa tem timeout via AbortController; se estourar (ou falhar por rede),
      // re-tenta com backoff curto — nesse intervalo as conexoes liberam e a
      // tentativa seguinte passa. Erro do PostgREST (RLS/query, tem `code`) NAO e
      // retentavel: falha rapido para o catch. So apos esgotar as tentativas o erro
      // sobe; o finally sempre destrava o loader.
      const LEITOS_TIMEOUT_MS = 8000;
      const LEITOS_MAX_TENTATIVAS = 3;
      const runLeitosQuery = async (): Promise<{ data: unknown; error: unknown; timedOut: boolean }> => {
        const controller = new AbortController();
        let timedOut = false;
        const timer = setTimeout(() => {
          timedOut = true;
          controller.abort();
        }, LEITOS_TIMEOUT_MS);
        try {
          const res = await (supabase
            .from('leitos')
            .select(`
              id, numero, status, tipo, setor_id, motivo_bloqueio,
              setor:setores!inner (
                id, nome, tipo, ala_id,
                ala:alas!inner ( id, hospital_id )
              ),
              internacoes (
                id, status, data_entrada, data_alta, queixa_principal, historia_clinica,
                hipotese_diagnostica, conduta_inicial, exames_relevantes, pendencias, agenda, previsao_alta, previsao_alta_hospitalar, paliativo, precaucao_isolamento, data_admissao_uti,
                setor_classificacao_id, leito_id, paciente_id, registrado_por,
                paciente:pacientes (
                  id, nome_completo, nome_social, data_nascimento, prontuario
                )
              )
            `) as any)
            // PERF: filtra a internacao ATIVA (data_alta IS NULL) no recurso aninhado —
            // corta as encerradas do payload sem derrubar os leitos vagos (o embed nao e
            // !inner, entao o filtro atua so no array de internacoes; a selecao em JS
            // permanece como rede de seguranca). Colunas de paciente enxugadas para as 4
            // usadas por mapLeitoToPatient.
            .is('internacoes.data_alta', null)
            .eq('setor.ala.hospital_id', currentHospital.id)
            .abortSignal(controller.signal);
          return { data: res.data, error: res.error, timedOut };
        } catch (e) {
          // Abort lanca; demais erros de rede tambem caem aqui.
          return { data: null, error: e, timedOut };
        } finally {
          clearTimeout(timer);
        }
      };

      let data: unknown = null;
      let error: unknown = null;
      for (let tentativa = 1; tentativa <= LEITOS_MAX_TENTATIVAS; tentativa++) {
        const res = await runLeitosQuery();
        if (!res.error) {
          data = res.data;
          error = null;
          break;
        }
        error = res.error;
        // Retentavel = timeout/abort (starvation) ou falha de rede sem `code` do
        // servidor. Erro do PostgREST tem `code` -> re-tentar nao adianta.
        const temCodigo =
          !!res.error && typeof res.error === "object" && "code" in res.error &&
          !!(res.error as { code?: string }).code;
        const retentavel = res.timedOut || !temCodigo;
        if (!retentavel || tentativa === LEITOS_MAX_TENTATIVAS) break;
        await new Promise((r) => setTimeout(r, 400 * tentativa)); // backoff 400ms, 800ms
      }

      if (error) throw error;

      let rows = (data || []) as any[];

      // MIGRAÇÃO: o filtro antigo por `sector` (código) / `department` (rótulo)
      // não tem coluna direta. Filtramos pelo setor do leito: por `tipo` (código
      // SectorType) ou `nome`. Quando só há `department`, tentamos casar por
      // setores.nome (best-effort — não há coluna department no schema novo).
      if (sector) {
        // `sector` pode chegar como código ("blue") OU como nome do banco
        // ("UCI 1"). O casamento e por IDENTIDADE de setor (nome real ou codigo
        // canonico resolvido do nome) — NUNCA por setores.tipo quando o pedido
        // e uma CLASSIFICACAO (clinico/cirurgico). Casar por tipo era o "escape
        // para o setor clinico": um valor de tipo poluido em selected_sector
        // fundia os leitos de TODOS os setores clinicos numa grade fantasma
        // (L01 repetido). Setor que nao resolve para um setor real casa NADA e o
        // mapa fica vazio, em vez de inventar leitos. Ver bedBelongsToSector.
        rows = rows.filter((r) => bedBelongsToSector(r.setor, sector));
      } else if (department) {
        rows = rows.filter((r) => r.setor?.nome === department);
      }

      const mappedPatients: Patient[] = rows
        .filter((leito) => !isGhostBed(leito.numero))
        .map(mapLeitoToPatient);

      // Ordena por número do leito (numérico). MIGRAÇÃO: sem display_order.
      const extractNumber = (bedNumber: string) => {
        const match = (bedNumber || '').match(/\d+/);
        return match ? parseInt(match[0], 10) : 0;
      };
      const sortedPatients = mappedPatients.sort(
        (a, b) => extractNumber(a.bedNumber) - extractNumber(b.bedNumber),
      );

      // Tarja de sinalizacao (fonte unica): deriva admissionStatus para os leitos
      // ocupados sinalizados (patient.id === internacoes.id quando ocupado).
      //  - Transferencia INTERNA: nao tem status proprio (CHECK colapsa em "ativa"),
      //    entao vem de logs_auditoria (mesma fonte da fila).
      //  - SAIDAS (alta/obito/transf. externa): a internacao fica ABERTA ate a
      //    liberacao fisica (Opcao A), com o status de saida em internacoes.status
      //    (internmentStatus) — dai derivamos a tarja.
      // TETO DE TEMPO nas consultas SECUNDARIAS (tarjas). Sem isso, uma resposta
      // que nunca chega (starvation no gateway HTTP/1.1) deixava isLoading preso e
      // o PageLoader eterno no Painel clinico — o watchdog acima cobria so leitos.
      // Estourou o teto: segue sem a tarja (degrada), nunca trava a tela.
      const SECUNDARIA_TIMEOUT_MS = 8000;
      const comTeto = <T,>(p: PromiseLike<T>, fallback: T): Promise<T> =>
        Promise.race([
          Promise.resolve(p).catch(() => fallback),
          new Promise<T>((resolve) => setTimeout(() => resolve(fallback), SECUNDARIA_TIMEOUT_MS)),
        ]);
      const [pendingTransferIds, sectorEntryById, exitDocsById] = await Promise.all([
        comTeto(pendingTransferPromise, new Set<string>()),
        comTeto(sectorEntryPromise, new Map<string, string>()),
        comTeto(exitDocsPromise, new Map<string, "death" | "discharge">()),
      ]);

      // ENTRADA do atendimento (sem desfecho): sinaliza no mapa o que falta concluir.
      //  - Admissao pendente: internacao ativa com admissao_validada_em NULL. Query
      //    TOLERANTE — se a coluna ainda nao existir no banco, validationAvailable
      //    fica false e a tarja fica INERTE (nao marca ninguem indevidamente).
      //  - SAPS pendente: avaliacoes_saps3 com status 'pendente' (ancorado em internacao_id).
      let validationAvailable = false;
      const validatedIds = new Set<string>();
      const sapsPendingIds = new Set<string>();
      {
        const semResposta = { data: null, error: { message: "timeout" } } as const;
        const [valRes, sapsRes] = await Promise.all([
          comTeto(
            supabase.from("internacoes").select("id, admissao_validada_em").is("data_alta", null),
            semResposta as any,
          ),
          comTeto(
            supabase.from("avaliacoes_saps3").select("internacao_id").eq("status", "pendente"),
            semResposta as any,
          ),
        ]);
        if (!valRes.error && valRes.data) {
          validationAvailable = true;
          for (const r of valRes.data as { id: string; admissao_validada_em: string | null }[]) {
            if (r.admissao_validada_em) validatedIds.add(r.id);
          }
        }
        for (const r of (sapsRes.data as { internacao_id: string | null }[] | null) ?? []) {
          if (r.internacao_id) sapsPendingIds.add(r.internacao_id);
        }
      }

      for (const p of sortedPatients) {
        if (p.isVacant) continue;
        // TPS: entrada no setor atual. Opcao X — a data MAIS RECENTE entre:
        //  (a) ultimo evento de entrada de setor (conclusao_transferencia_interna/
        //      conclusao_realocacao_setor), e
        //  (b) data_admissao_uti (a "Admissao no setor" editavel na Edicao Avancada),
        // com fallback data_entrada (admissao hospitalar) para quem nunca transferiu
        // nem tem admissao de setor registrada. Assim, editar a admissao no setor
        // reflete no TPS, e uma transferencia posterior tambem. (DIH continua
        // ancorado em data_entrada, inalterado.)
        {
          const eventEntry = sectorEntryById.get(p.id) ?? null;
          const utiAdm = p.utiAdmissionDate?.[0] ?? null;
          const candidates = [eventEntry, utiAdm].filter(Boolean) as string[];
          p.sectorSince = candidates.length
            ? candidates.reduce((a, b) => (new Date(a).getTime() >= new Date(b).getTime() ? a : b))
            : (p.admissionDate ?? null);
        }
        if (pendingTransferIds.has(p.id)) {
          p.admissionStatus = ADMISSION_STATUS.INTERNAL_TRANSFER_PENDING;
          continue;
        }
        // SAIDA pelo doc em altas (mesma fonte da cockpit) — vence o status cru,
        // cobrindo o caso do status nao ter virado obito/alta (dado antigo/escrita
        // que nao pegou). Doc suspenso ja foi filtrado.
        const exitKind = exitDocsById.get(p.id);
        if (exitKind === "death") { p.admissionStatus = ADMISSION_STATUS.DEATH; continue; }
        if (exitKind === "discharge") { p.admissionStatus = ADMISSION_STATUS.DISCHARGE_GIVEN; continue; }
        // internmentStatus carrega, em runtime, o internacoes.status real (o TIPO do
        // campo no view-model e outro dominio — cast para string p/ ler o valor cru).
        switch (p.internmentStatus as unknown as string | null) {
          case "alta":
            p.admissionStatus = ADMISSION_STATUS.DISCHARGE_GIVEN;
            break;
          case "obito":
            p.admissionStatus = ADMISSION_STATUS.DEATH;
            break;
          case "transferida":
            p.admissionStatus = ADMISSION_STATUS.EXTERNAL_TRANSFER_PENDING;
            break;
          default:
            // "ativa"/"cancelada": sem desfecho → sinaliza ENTRADA pendente.
            // Precedencia (decisao do Artur): admissao pendente ANTES de SAPS.
            if (validationAvailable && !validatedIds.has(p.id)) {
              p.admissionStatus = "admissao_pendente";
            } else if (sapsPendingIds.has(p.id) && sectorRequiresSaps(p.sector)) {
              // REGRA ABSOLUTA (Artur): SAPS 3 so se aplica a UTI 1/UTI 2/UCI 2.
              // A linha pendente em avaliacoes_saps3 ancora em internacao_id e
              // acompanha o paciente na desescalada (UTI -> enfermaria). Sem este
              // gate, a tarja viajava para setores onde SAPS nao se aplica.
              p.admissionStatus = "saps_pendente";
            }
            break;
        }
      }

      dados = sortedPatients;
      ok = true;
    } catch (error) {
      falha = error;
      console.error('Error fetching patients:', error);
    } finally {
      const r = controle.concluir(ticket, ok);
      if (r.aplicar && dados) {
        setPatients(dados);
        escopoDadosRef.current = escopoDaCarga;
        setEscopoDados(escopoDaCarga);
        setAtualizadoEm(new Date());
      } else if (r.avisarErro && escopoDadosRef.current !== escopoDaCarga) {
        // Falhou a carga de um escopo NOVO (troca de setor/hospital): a lista
        // em memoria e do escopo anterior e nunca pode ser mostrada; sem isto a
        // barreira deixava a tela "carregando" para sempre. Fica lista vazia
        // do escopo atual + toast + aviso com "Tentar novamente".
        setPatients([]);
        escopoDadosRef.current = escopoDaCarga;
        setEscopoDados(escopoDaCarga);
        setAtualizadoEm(null);
      }
      if (r.desatualizado === true) setDesatualizadoDesde((d) => d ?? new Date());
      if (r.desatualizado === false) setDesatualizadoDesde(null);
      // So alerta o usuario na carga EXPLICITA/inicial. Em refetch de FUNDO (silent —
      // realtime/polling, intermitente na VPS), uma falha transitoria NAO deve
      // estourar toast sozinha: mantem os dados ja na tela (nao limpa setPatients) e
      // registra so no console. Antes, um blip de rede no refetch de fundo disparava
      // "Erro ao carregar pacientes" sem o usuario fazer nada, com dados validos na tela.
      // Antes: so `!silent` avisava. Agora tambem avisa quando uma recarga
      // silenciosa falha depois de superar uma carga explicita que ficou sem
      // dados (o mapa ficaria vazio sem erro).
      if (r.avisarErro) {
        toast({
          title: "Erro ao carregar pacientes",
          description: `Não foi possível carregar os dados dos pacientes.${falha instanceof Error && falha.message ? ` Motivo: ${falha.message}` : ''}`,
          variant: "destructive",
        });
      }
      if (r.desligarLoader) setIsLoading(false);
    }
  };

  const updatePatient = async (patientId: string, updates: Partial<Patient>) => {
    try {
      const target = patients.find((p) => p.id === patientId);

      // Campos clínicos da internação.
      const internacaoUpdates: Record<string, any> = {};
      if (updates.diagnoses !== undefined) internacaoUpdates.hipotese_diagnostica = updates.diagnoses.join('\n');
      if (updates.medicalHistory !== undefined) internacaoUpdates.historia_clinica = updates.medicalHistory.join('\n');
      if (updates.relevantExams !== undefined) internacaoUpdates.exames_relevantes = updates.relevantExams.join('\n');
      if (updates.pendencies !== undefined) internacaoUpdates.pendencias = updates.pendencies.join('\n');
      if (updates.schedule !== undefined) internacaoUpdates.agenda = updates.schedule.join('\n');
      if (updates.internmentStatus !== undefined) internacaoUpdates.status = updates.internmentStatus;
      if (updates.utiDischargePrediction !== undefined) internacaoUpdates.previsao_alta = (updates.utiDischargePrediction || []).join('\n') || null;
      if (updates.hospitalDischargePrediction !== undefined) internacaoUpdates.previsao_alta_hospitalar = updates.hospitalDischargePrediction?.trim() || null;
      if (updates.isPalliative !== undefined) internacaoUpdates.paliativo = updates.isPalliative === true;
      if (updates.isolationPrecautions !== undefined) internacaoUpdates.precaucao_isolamento = updates.isolationPrecautions?.trim() || null;
      if (updates.utiAdmissionDate !== undefined) internacaoUpdates.data_admissao_uti = (updates.utiAdmissionDate || [])[0] || null;

      // Campos de cadastro do paciente.
      const pacienteUpdates: Record<string, any> = {};
      // MIGRAÇÃO: `name` é derivado (nome_social || nome_completo); ao gravar,
      // atualizamos nome_completo.
      if (updates.name !== undefined) pacienteUpdates.nome_completo = normalizePatientName(updates.name);

      // Campos do leito.
      const leitoUpdates: Record<string, any> = {};
      if (updates.bedNumber !== undefined) leitoUpdates.numero = updates.bedNumber;

      // MIGRAÇÃO: campos sem coluna no schema novo — NÃO gravados (mantidos só no
      // estado local para a UI): age, highlighted*, medicalResponsibility,
      // displayOrder, todo o bloco uti_*, psmStatus, clinicalStatus, isVacant,
      // admissionHistory, sector, allocationStatus, isDoorPatient.
      // admission_date permanece IMUTÁVEL via updatePatient (regra pré-migração).

      const isOccupied = target ? !target.isVacant : true;

      if (isOccupied && Object.keys(internacaoUpdates).length > 0) {
        const { error } = await supabase
          .from('internacoes')
          .update(internacaoUpdates)
          .eq('id', patientId); // patientId = internacoes.id quando ocupado
        if (error) throw error;
      }

      if (
        isOccupied &&
        (Object.keys(pacienteUpdates).length > 0 || Object.keys(leitoUpdates).length > 0)
      ) {
        // Precisamos de paciente_id / leito_id — não estão no view-model Patient.
        const { data: intc } = await supabase
          .from('internacoes')
          .select('paciente_id, leito_id')
          .eq('id', patientId)
          .maybeSingle();
        const paciente_id = (intc as any)?.paciente_id;
        const leito_id = (intc as any)?.leito_id;
        if (paciente_id && Object.keys(pacienteUpdates).length > 0) {
          const { error } = await supabase.from('pacientes').update(pacienteUpdates).eq('id', paciente_id);
          if (error) throw error;
        }
        if (leito_id && Object.keys(leitoUpdates).length > 0) {
          const { error } = await supabase.from('leitos').update(leitoUpdates).eq('id', leito_id);
          if (error) throw error;
        }
      }

      if (!isOccupied && Object.keys(leitoUpdates).length > 0) {
        // Leito vago: patientId = leitos.id.
        const { error } = await supabase.from('leitos').update(leitoUpdates).eq('id', patientId);
        if (error) throw error;
      }

      console.log('Updating patient:', patientId); // dados clínicos NÃO são logados (LGPD)

      setPatients(prev => prev.map(p =>
        p.id === patientId ? { ...p, ...updates } : p
      ));

      toast({
        title: "Paciente atualizado",
        description: "As informações foram salvas com sucesso.",
      });
    } catch (error) {
      console.error('Error updating patient:', error);
      toast({
        title: "Erro ao atualizar",
        description: `Não foi possível salvar as alterações.${error instanceof Error && error.message ? ` Motivo: ${error.message}` : ''}`,
        variant: "destructive",
      });
      throw error;
    }
  };

  const createPatient = async (patient: Omit<Patient, 'id'>, _departmentValue?: Department) => {
    try {
      if (!currentHospital || !currentState) {
        throw new Error('Hospital unit and state must be selected');
      }

      // Resolve o setor (do hospital atual) que corresponde ao código/rótulo do leito.
      const { data: setoresData, error: setoresError } = await (supabase
        .from('setores')
        .select('id, nome, tipo, ala:alas!inner(hospital_id)') as any)
        .eq('ala.hospital_id', currentHospital.id);
      if (setoresError) throw setoresError;

      const wanted = patient.sector as string;
      // Casamento por IDENTIDADE de setor: nome real OU codigo canonico resolvido
      // do nome (bedBelongsToSector). O antigo `s.tipo===wanted || s.nome===wanted`
      // falhava porque `wanted` e um CODIGO (ex.: "blue" = UCI 1) e nunca iguala
      // setores.tipo (clinico/cirurgico) nem setores.nome ("UCI 1") — por isso o
      // erro "Setor 'blue' nao encontrado" ao criar leito extra.
      const setorMatch = ((setoresData || []) as any[]).find(
        (s) => bedBelongsToSector(s, wanted),
      );
      if (!setorMatch) {
        throw new Error(`Setor "${wanted}" não encontrado no hospital atual.`);
      }

      const criadoPor = await resolveProfissionalId(user?.id);

      // MIGRAÇÃO: createPatient agora cria um LEITO (leitos são a nova unidade
      // física). A admissão clínica (paciente + internação) NÃO é criada aqui —
      // pacientes.prontuario é obrigatório e não há gerador de prontuário
      // disponível neste hook; a admissão pertence ao fluxo dedicado. Os campos
      // clínicos recebidos em `patient` NÃO são persistidos (só ecoados na UI).
      const { data: leito, error } = await supabase
        .from('leitos')
        .insert({
          numero: patient.bedNumber,
          setor_id: setorMatch.id,
          status: 'livre',
          tipo: 'leito', // CHECK leitos_tipo_check: leito | maca ('comum' violava)
          criado_por: criadoPor,
        })
        .select()
        .single();

      if (error) throw error;

      const newPatient: Patient = {
        // Leito recém-criado (vago): id = leitos.id.
        ...(patient as Patient),
        id: (leito as any).id,
        bedNumber: (leito as any).numero,
        sector: patient.sector,
        isVacant: true,
        createdBy: user?.id || undefined,
      };

      setPatients(prev => [...prev, newPatient]);

      toast({
        title: "Leito criado",
        description: `Leito ${newPatient.bedNumber} adicionado com sucesso.`,
      });

      return newPatient;
    } catch (error) {
      console.error('Error creating patient:', error);
      toast({
        title: "Erro ao criar leito",
        description: `Não foi possível adicionar o leito.${error instanceof Error && error.message ? ` Motivo: ${error.message}` : ''}`,
        variant: "destructive",
      });
      throw error;
    }
  };

  // IMPORTANT: leitos são fixos. "Excluir" um leito fixo não remove a linha —
  // encerra a internação ativa (data_alta) e devolve o leito à higienização,
  // mantendo-o disponível como vago no mapa. Leitos EXTRA (macas) são removidos.
  const deletePatient = async (patientId: string, options = { showToast: true, updateLocalState: true }) => {
    try {
      const target = patients.find((p) => p.id === patientId);
      const bedNumberUpper = (target?.bedNumber || '').toUpperCase();
      const isExtra = target
        ? (isExtraBed(target.bedNumber)
            || bedNumberUpper.startsWith('_GHOST_')
            || bedNumberUpper.startsWith('ARCHIVED-'))
        : false;

      // MIGRAÇÃO: a RPC `archive_patient_bed_data` e as checagens em
      // `patient_encounters` / `patient_movements` (tabelas mortas) foram
      // removidas. O histórico clínico agora fica preservado na própria
      // internação encerrada (data_alta preenchida) e nas tabelas filhas
      // (evolucoes, sinais_vitais, ...) que continuam apontando para ela.

      if (target && !target.isVacant) {
        // Ocupado → patientId = internacoes.id. Encerra a internação e obtém o leito.
        const { data: closed, error } = await supabase
          .from('internacoes')
          .update({ data_alta: new Date().toISOString(), status: 'alta' })
          .eq('id', patientId)
          .select('leito_id')
          .maybeSingle();
        if (error) throw error;

        const leitoId = (closed as any)?.leito_id;
        if (leitoId) {
          if (isExtra) {
            // Leito extra: libera e remove a linha do leito.
            conferirEscritaSecundaria(
              await supabase.from('leitos').delete().eq('id', leitoId),
              'Remoção do leito extra',
            );
          } else {
            conferirEscritaSecundaria(
              await supabase.from('leitos').update({ status: 'higienizacao' }).eq('id', leitoId),
              'Status do leito (higienização)',
            );
          }
        }
      } else if (isExtra) {
        // Leito extra VAGO → patientId = leitos.id: remove a linha do leito.
        const { error } = await supabase.from('leitos').delete().eq('id', patientId);
        if (error) throw error;
      } else {
        // Leito fixo já vago → apenas garante status vago (patientId = leitos.id).
        const { error } = await supabase.from('leitos').update({ status: 'livre' }).eq('id', patientId);
        if (error) throw error;
      }

      if (options.updateLocalState) {
        if (isExtra) {
          setPatients(prev => prev.filter(p => p.id !== patientId));
        } else {
          setPatients(prev => prev.map(p => (
            p.id === patientId
              ? ({
                  ...p,
                  name: '',
                  diagnoses: [],
                  medicalHistory: [],
                  relevantExams: [],
                  pendencies: [],
                  schedule: [],
                  admissionHistory: '',
                  isVacant: true,
                } as unknown as Patient)
              : p
          )));
        }
      }

      if (options.showToast) {
        toast({
          title: isExtra ? "Leito extra excluído" : "Leito desocupado",
          description: isExtra
            ? `${target?.bedNumber ?? 'Leito'} foi removido do setor.`
            : "Os dados do paciente foram removidos. O leito permanece disponível no mapa.",
        });
      }
    } catch (error) {
      console.error('Error vacating/deleting bed:', error);
      if (options.showToast) {
        toast({
          title: "Erro ao excluir",
          description: `Não foi possível excluir o leito.${error instanceof Error && error.message ? ` Motivo: ${error.message}` : ''}`,
          variant: "destructive",
        });
      }
      throw error;
    }
  };

  /**
   * Libera o leito de um paciente pré-admissão / pós-alta sinalizada.
   * MIGRAÇÃO: a auditoria em `patient_movements` (tabela morta) foi trocada por
   * um registro em `logs_auditoria`. A RPC `archive_patient_bed_data` e a
   * ramificação por `patients.admission_status` (coluna inexistente) foram
   * removidas — a função encerra a internação, libera o leito e audita.
   */
  const releaseBedPreAdmission = async (
    patientId: string,
    opts: { reason?: string; reasonNote?: string } = {},
  ) => {
    try {
      if (!currentHospital || !currentState) {
        throw new Error('Hospital e estado precisam estar selecionados.');
      }
      const target = patients.find((p) => p.id === patientId);
      // Transferencia interna = CONTINUIDADE: nao encerra o atendimento nem libera o
      // leito de origem aqui (a conclusao da transferencia move a internacao e poe a
      // origem em higienizacao). O paciente permanece visivel ate la.
      const isInternalTransferContinuity =
        !!target && !target.isVacant && target.admissionStatus === ADMISSION_STATUS.INTERNAL_TRANSFER_PENDING;

      const { data: { user: authUser } } = await supabase.auth.getUser();
      const profissionalId = await resolveProfissionalId(authUser?.id);

      let leitoId: string | null = null;
      let pacienteId: string | null = null;

      if (isInternalTransferContinuity) {
        // TRANSITO: transferencia interna NAO encerra o atendimento, mas liberar o
        // leito tira o paciente do leito de ORIGEM — ele fica "em transito"
        // (leito_id = NULL, status 'ativa', data_alta NULL) ate ser alocado no leito
        // de DESTINO pela fila. O leito de origem LIBERA na hora, disponivel para
        // outro paciente, sem travar o fluxo de movimentacao. (Requer
        // internacoes.leito_id anulavel — aplicado no banco.)
        const { data: inter, error } = await supabase
          .from('internacoes')
          .select('leito_id, paciente_id')
          .eq('id', patientId)
          .maybeSingle();
        if (error) throw error;
        const row = inter as { leito_id: string | null; paciente_id: string | null } | null;
        const origemLeito = row?.leito_id ?? null;
        pacienteId = row?.paciente_id ?? null;
        // Tira o paciente do leito (em transito), mantendo o atendimento ATIVO.
        const { error: transitErr } = await supabase
          .from('internacoes')
          .update({ leito_id: null })
          .eq('id', patientId);
        if (transitErr) throw transitErr;
        // Libera o leito de origem (cai no update status='livre' abaixo).
        leitoId = origemLeito;
      } else if (target && !target.isVacant) {
        // Ocupado → patientId = internacoes.id. Encerra a internação AGORA (data_alta):
        // este e o unico ponto que fecha o atendimento no ciclo Opcao A (a sinalizacao
        // deixa a internacao aberta com o status de saida). Preserva o TIPO de desfecho
        // ja sinalizado — obito nao pode virar alta na liberacao.
        const closingStatus =
          target.admissionStatus === ADMISSION_STATUS.DEATH
            ? 'obito'
            : target.admissionStatus === ADMISSION_STATUS.EXTERNAL_TRANSFER_PENDING
              ? 'transferida'
              : 'alta';
        const { data: closed, error } = await supabase
          .from('internacoes')
          .update({ data_alta: new Date().toISOString(), status: closingStatus })
          .eq('id', patientId)
          .select('leito_id, paciente_id')
          .maybeSingle();
        if (error) throw error;
        leitoId = (closed as any)?.leito_id ?? null;
        pacienteId = (closed as any)?.paciente_id ?? null;
      } else {
        // Vago → patientId = leitos.id.
        leitoId = patientId;
      }

      if (leitoId) {
        const { error: leitoErr } = await supabase.from('leitos').update({ status: 'livre' }).eq('id', leitoId);
        if (leitoErr) throw leitoErr;
      }

      // Auditoria da liberação em logs_auditoria.
      const motivo = [opts.reason || 'Liberação de leito', opts.reasonNote]
        .filter(Boolean)
        .join(' — ');
      await supabase.from('logs_auditoria').insert({
        tipo_evento: 'liberacao_leito',
        nome_tabela: 'internacoes',
        registro_id: patientId,
        internacao_id: target && !target.isVacant ? patientId : null,
        paciente_id: pacienteId,
        ator_user_id: authUser?.id ?? null,
        profissional_id: profissionalId,
        motivo: motivo || null,
        hospital_id: currentHospital.id,
      } as any);

      // O leito de origem foi vacado em TODOS os caminhos agora (desfecho encerra +
      // libera; transferencia interna poe o paciente em transito e libera a origem).
      // Limpa o card otimisticamente — a origem fica vaga na hora.
      setPatients((prev) =>
        prev.map((p) =>
          p.id === patientId
            ? ({
                ...p,
                name: '',
                diagnoses: [],
                medicalHistory: [],
                relevantExams: [],
                pendencies: [],
                schedule: [],
                admissionHistory: '',
                age: '',
                medicalResponsibility: undefined,
                utiAdmissionDate: [],
                utiDischargePrediction: [],
                hospitalDischargePrediction: '',
                isPalliative: false,
                isolationPrecautions: '',
                utiAllergies: [],
                utiAdmissionReason: [],
                utiCurrentStatus: [],
                utiDevices: [],
                utiCulturesAntibiotics: [],
                utiSpecialties: [],
                utiOriginSector: [],
                utiDailyConducts: [],
                psmStatus: null,
                clinicalStatus: null,
                admissionDate: '',
                admissionStatus: undefined,
                admittedAt: null,
                isVacant: true,
              } as unknown as Patient)
            : p,
        ),
      );

      toast(
        isInternalTransferContinuity
          ? {
              title: 'Paciente em trânsito',
              description: 'O paciente saiu do leito (origem liberada) e está aguardando alocação no setor de destino. Conclua pela "Alocação direta" na fila do destino.',
            }
          : {
              title: 'Leito liberado',
              description: 'Leito desocupado no mapa. O prontuário do paciente foi preservado no histórico.',
            },
      );
    } catch (error) {
      console.error('Error releasing pre-admission bed:', error);
      toast({
        title: 'Erro ao liberar leito',
        description: 'Não foi possível liberar a pré-admissão.',
        variant: 'destructive',
      });
      throw error;
    }
  };

  const reorderPatients = async (reorderedPatients: Patient[]) => {
    // MIGRAÇÃO: não existe coluna display_order no schema novo. A reordenação
    // passa a ser apenas otimista/local (não persistida). Assinatura preservada.
    const updates = reorderedPatients.map((patient, index) => ({
      id: patient.id,
      display_order: index,
    }));

    setPatients(prev => {
      const updatedPatients = prev.map(p => {
        const orderUpdate = updates.find(u => u.id === p.id);
        return orderUpdate ? { ...p, displayOrder: orderUpdate.display_order } : p;
      });
      return updatedPatients.sort((a, b) => (a.displayOrder || 0) - (b.displayOrder || 0));
    });
  };

  useEffect(() => {
    if (!carregar) return;
    if (!currentHospital || !currentState) return;
    const controleDeVez = vezRef.current; // copia local para o cleanup

    fetchPatients();

    // PERF: a query do mapa (leitos + joins) custa ~1s por request contra o
    // gateway (HTTP/1.1 + TLS caro na VPS). Antes, CADA evento de realtime
    // disparava um refetch imediato — numa operação ativa (várias internações/
    // leitos mudando) isso recarregava o mapa a cada segundo, travando a tela.
    // Agora os eventos são COALESCIDOS: uma rajada de mudanças vira um único
    // refetch após um curto intervalo de silêncio (debounce).
    let debounceTimer: ReturnType<typeof setTimeout> | null = null;
    const scheduleRefetch = () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = null;
        fetchPatients({ silent: true });
      }, 800);
    };

    // MIGRAÇÃO realtime: canal antigo em `patients` trocado por `internacoes` +
    // `leitos`. O payload não traz os joins (setor/paciente), então cada evento
    // agenda um refetch debounced (mais simples e robusto que o mapper incremental).
    // PERF: o fetch inicial (acima) ja carrega no mount/troca de setor. O primeiro
    // SUBSCRIBED nao deve refazer (era um segundo fetch do hospital inteiro por
    // entrada de setor). So refazemos em RE-conexao (recuperar mudancas perdidas).
    let firstSubscribe = true;
    const channelName = `patients-changes-${currentHospital.id}-${sector || department || 'all'}`;
    const channel = supabase
      .channel(channelName)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'internacoes' },
        () => { scheduleRefetch(); },
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'leitos' },
        () => { scheduleRefetch(); },
      )
      .on(
        // Tarja de sinalizacao (transf. interna) vive em logs_auditoria, nao numa
        // coluna — sem este listener o mapa so a via ao recarregar. logs_auditoria e
        // tabela de ALTO volume, entao filtramos NO CLIENTE: so refazemos quando o
        // evento afeta a tarja (sinalizacao/conclusao/cancelamento/movimentacao). O
        // debounce ja coalesce rajadas.
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'logs_auditoria' },
        (payload) => {
          const tipo = (payload?.new as { tipo_evento?: string } | undefined)?.tipo_evento || '';
          if (/^(sinalizacao_|conclusao_|cancelamento_|movimentacao_)/.test(tipo)) {
            scheduleRefetch();
          }
        },
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          console.log('[usePatients] Realtime SUBSCRIBED — mapa atualiza em tempo real');
          // Primeiro SUBSCRIBED: o fetch inicial ja carregou — nao refazer.
          // Reconexoes seguintes: refetch silencioso (recupera mudancas perdidas
          // sem piscar o loader).
          if (!firstSubscribe) fetchPatients({ silent: true });
          firstSubscribe = false;
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT') {
          console.warn('[usePatients] Realtime problema:', status, '— fazendo refetch manual');
          scheduleRefetch();
        }
      });

    return () => {
      if (debounceTimer) clearTimeout(debounceTimer);
      controleDeVez.invalidar(); // carga em voo do setor anterior nao aplica mais
      supabase.removeChannel(channel);
    };
  }, [department, sector, currentHospital, currentState, carregar, user?.id]);

  // Barreira de render: lista de outro escopo nunca e devolvida (nem no quadro
  // entre a troca de setor e o efeito rodar).
  const visao = visaoDoEscopo(patients, escopoDados, escopoDe(currentHospital?.id, department, sector, { estadoId: currentState?.id, usuarioId: user?.id }), isLoading, carregar);
  return {
    patients: visao.lista,
    isLoading: visao.carregando,
    /** Ultima recarga falhou e a lista exibida e anterior a ela. */
    dadosDesatualizados: visao.mesmoEscopo && desatualizadoDesde !== null,
    atualizadoEm: visao.mesmoEscopo ? atualizadoEm : null,
    updatePatient,
    createPatient,
    deletePatient,
    releaseBedPreAdmission,
    reorderPatients,
    // refetch manual (botao Atualizar / pos-mutacao) e SILENCIOSO: o feedback e o
    // proprio spinner do botao; o loader de tela cheia so aparece na troca de setor
    // (fetch inicial do efeito).
    refetch: () => fetchPatients({ silent: true }),
  };
}
