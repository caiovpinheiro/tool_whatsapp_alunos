import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Eye,
  EyeOff,
  ChevronLeft,
  ChevronRight,
  RefreshCw,
  Send,
  CheckCircle,
  XCircle,
  HelpCircle,
  TrendingUp,
  Edit3,
  AlertCircle,
} from 'lucide-react';
import { Header } from '../components/Header';
import { OutcomeMarkerModal } from '../components/OutcomeMarkerModal';
import { AssignConsultorModal } from '../components/AssignConsultorModal';
import { CreateManualLeadModal } from '../components/CreateManualLeadModal';
import {
  CATEGORY_LABEL,
  getMeuPainelBaseLabel,
  MEU_PAINEL_CATEGORIES,
  OUTCOME_SHORT_LABEL,
  OUTCOME_TONE,
  RETENTION_SHORT_LABEL,
  RETENTION_TONE,
  fetchMeuPainelList,
  fetchMeuPainelStats,
  MEU_PAINEL_PAGE_SIZES,
  fetchConsultoresDistintos,
  getConsultoresAcademicos,
  hasFullAccess,
  readConsultorIdentity,
  type MeuPainelCategory,
  type MeuPainelItem,
  type MeuPainelPageSize,
  type MeuPainelStats,
  type OutcomeKind,
} from '../services/meuPainelApi';
import { crmFonteLabel } from '../services/crmFonte';

type RangeKey = 'today' | '7d' | '30d' | '90d' | 'all';

const RANGE_OPTIONS: Array<{ key: RangeKey; label: string; days?: number }> = [
  { key: 'today', label: 'Hoje' },
  { key: '7d', label: '7d', days: 7 },
  { key: '30d', label: '30d', days: 30 },
  { key: '90d', label: '90d', days: 90 },
  { key: 'all', label: 'Tudo' },
];

const EMPTY_STATS: MeuPainelStats = {
  total_atribuido: 0,
  total_opt_out: 0,
  total_marcado: 0,
  total_revertido: 0,
  total_confirmado: 0,
  total_sem_contato: 0,
  total_outro: 0,
  taxa_reversao: 0,
};

function fmtInt(n: number | null | undefined): string {
  return Number(n ?? 0).toLocaleString('pt-BR');
}

function fmtPct(v: number): string {
  if (!isFinite(v) || isNaN(v)) return '0%';
  return `${(v * 100).toFixed(1).replace('.', ',')}%`;
}

function fmtDateTime(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('pt-BR', {
      day: '2-digit', month: '2-digit', year: '2-digit',
      hour: '2-digit', minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function localYmd(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function presetDateRange(range: RangeKey): { from: string | null; to: string | null } {
  const today = new Date();
  const todayYmd = localYmd(today);
  if (range === 'all') return { from: null, to: null };
  if (range === 'today') return { from: todayYmd, to: todayYmd };
  const opt = RANGE_OPTIONS.find((o) => o.key === range);
  if (!opt?.days) return { from: null, to: null };
  const from = new Date();
  from.setDate(from.getDate() - opt.days);
  return { from: localYmd(from), to: todayYmd };
}

export default function MeuPainelPage() {
  const identity = useMemo(() => readConsultorIdentity(), []);
  // "isAdmin" aqui = poder pleno (admin OU Supervisor Acadêmico). Mantém o nome
  // legado pra não trocar 20 lugares; semântica ampliada na decisão de 10/06/2026.
  const isAdmin = hasFullAccess(identity);
  // Quando tem poder pleno, permite alternar entre "Meus leads" e "Todos"
  const [adminViewAll, setAdminViewAll] = useState(isAdmin);
  const [adminConsultorFilter, setAdminConsultorFilter] = useState('');
  const [consultorOptions, setConsultorOptions] = useState<string[]>([]);

  const consultorParaApi =
    isAdmin && adminViewAll
      ? adminConsultorFilter || '*'
      : identity.nome || identity.username || '';
  const consultorNomeParaInsert = identity.nome || identity.username || '';

  const [range, setRange] = useState<RangeKey>('today');
  const [category, setCategory] = useState<MeuPainelCategory | ''>('processos-caa');
  const [search, setSearch] = useState('');
  const [appliedSearch, setAppliedSearch] = useState('');
  const [stats, setStats] = useState<MeuPainelStats>(EMPTY_STATS);
  const [items, setItems] = useState<MeuPainelItem[]>([]);
  const [listTotal, setListTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState<MeuPainelPageSize>(50);
  const [loading, setLoading] = useState(true);
  const [listLoading, setListLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [modalItem, setModalItem] = useState<MeuPainelItem | null>(null);
  const [assignItem, setAssignItem] = useState<MeuPainelItem | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  /** false = todos os leads; true = só Wesley/Danubia (consultor preenchido). */
  const [somenteAtribuidos, setSomenteAtribuidos] = useState(false);

  // Custom date range — input state (tracks what user typed, not yet applied)
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  // Applied state: only changes on "Aplicar" click or preset click
  const [appliedFrom, setAppliedFrom] = useState<string | null>(null);
  const [appliedTo, setAppliedTo] = useState<string | null>(null);
  const [usingCustomRange, setUsingCustomRange] = useState(false);

  const applyCustomRange = useCallback(() => {
    if (!customFrom && !customTo) return;
    setAppliedFrom(customFrom || null);
    setAppliedTo(customTo || null);
    setUsingCustomRange(true);
    setPage(1);
  }, [customFrom, customTo]);

  const selectPresetRange = useCallback((key: RangeKey) => {
    setRange(key);
    setUsingCustomRange(false);
    setAppliedFrom(null);
    setAppliedTo(null);
    setCustomFrom('');
    setCustomTo('');
    setPage(1);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setAppliedSearch(search.trim());
      setPage(1);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [search]);

  const listFiltersBase = useMemo(() => {
    const preset = presetDateRange(range);
    const from = usingCustomRange ? appliedFrom : preset.from;
    const to = usingCustomRange ? appliedTo : preset.to;
    return {
      consultor: consultorParaApi,
      role: isAdmin && adminViewAll ? (identity.role || 'admin') : null,
      categoria: isAdmin && adminViewAll ? (identity.categoria || null) : null,
      category: (category || null) as MeuPainelCategory | null,
      from,
      to,
      search: appliedSearch || null,
    };
  }, [
    consultorParaApi,
    isAdmin,
    adminViewAll,
    adminConsultorFilter,
    identity.role,
    identity.categoria,
    category,
    range,
    usingCustomRange,
    appliedFrom,
    appliedTo,
    appliedSearch,
  ]);

  const reloadSummary = useCallback(async () => {
    if (!consultorParaApi) return;
    try {
      const s = await fetchMeuPainelStats(listFiltersBase);
      setStats(s.stats);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar';
      setError(msg);
    }
  }, [consultorParaApi, listFiltersBase]);

  const reloadList = useCallback(async () => {
    if (!consultorParaApi) {
      setListLoading(false);
      return;
    }
    setListLoading(true);
    setError(null);
    try {
      const offset = (page - 1) * pageSize;
      const l = await fetchMeuPainelList({
        ...listFiltersBase,
        somente_atribuidos: somenteAtribuidos,
        limit: pageSize,
        offset,
      });
      setItems(l.items);
      setListTotal(l.total);
      const maxPage = Math.max(1, Math.ceil(l.total / pageSize));
      if (page > maxPage) setPage(maxPage);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Erro ao carregar';
      setError(msg);
    } finally {
      setListLoading(false);
    }
  }, [consultorParaApi, listFiltersBase, page, pageSize, somenteAtribuidos]);

  const reload = useCallback(async () => {
    if (!consultorParaApi) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      await Promise.all([reloadSummary(), reloadList()]);
    } finally {
      setLoading(false);
    }
  }, [consultorParaApi, reloadSummary, reloadList]);

  useEffect(() => {
    setPage(1);
  }, [listFiltersBase]);

  useEffect(() => {
    if (!isAdmin) return;
    const academic = getConsultoresAcademicos();
    fetchConsultoresDistintos()
      .then((r) => {
        const merged = [...new Set([...academic, ...(r.consultores || [])])].sort((a, b) =>
          a.localeCompare(b, 'pt-BR')
        );
        setConsultorOptions(merged);
      })
      .catch(() => setConsultorOptions(academic));
  }, [isAdmin]);

  useEffect(() => {
    if (!consultorParaApi) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      try {
        await reloadSummary();
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [consultorParaApi, reloadSummary]);

  useEffect(() => {
    reloadList();
  }, [reloadList]);

  const totalPages = Math.max(1, Math.ceil(listTotal / pageSize));

  const safePage = Math.min(page, totalPages);
  const rangeStart = listTotal === 0 ? 0 : (safePage - 1) * pageSize + 1;
  const rangeEnd = listTotal === 0 ? 0 : Math.min(safePage * pageSize, listTotal);

  const noIdentity = !identity.username && !identity.nome && !isAdmin;

  return (
    <div className="min-h-screen bg-gray-50">
      <Header showHistoryButton={false} />

      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5">
        <div className="rounded-lg border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-950">
          <strong>Fonte: {crmFonteLabel()}</strong>
          {' — '}
          desfecho vem da tabulação <strong>Retido?</strong> (Sim/Não) ao fechar a conversa no CRM.
          Não há marcação manual. O histórico anterior ao Novo CRM aparece com badge Legado.
        </div>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div>
            <h1 className="text-xl sm:text-2xl font-semibold text-gray-900 flex items-center gap-2">
              <TrendingUp className="w-6 h-6 text-whatsapp-600" />
              Meu Painel
            </h1>
            <p className="text-xs sm:text-sm text-gray-500 mt-1">
              {isAdmin && adminViewAll
                ? adminConsultorFilter
                  ? `Filtrando consultor: ${adminConsultorFilter}`
                  : 'Mostrando todos os leads (modo admin)'
                : `Leads atribuídos a você: ${identity.nome || identity.username || '—'}`}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {isAdmin && (
              <button
                type="button"
                onClick={() => {
                  setAdminViewAll((v) => !v);
                  if (adminViewAll) setAdminConsultorFilter('');
                }}
                className="px-3 py-2 text-xs font-semibold rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-gray-700"
              >
                {adminViewAll ? 'Ver apenas meus' : 'Ver todos (admin)'}
              </button>
            )}
            <button
              type="button"
              onClick={reload}
              disabled={loading}
              className="inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-50"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
              Atualizar
            </button>
          </div>
        </div>

        {noIdentity && (
          <div className="rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-900 px-3 py-2 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <div>
              Sua identidade de consultor não foi informada na URL. Esta página só funciona quando aberta
              de dentro do dcz-crm-sync (que injeta <code>?consultor=...&amp;consultor_nome=...</code>).
            </div>
          </div>
        )}

        {/* Filtros */}
        <div className="bg-white rounded-xl border border-gray-100 p-3 flex flex-wrap items-center gap-2 shadow-sm">
          <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Período</span>
          <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
            {RANGE_OPTIONS.map((r) => (
              <button
                key={r.key}
                type="button"
                onClick={() => selectPresetRange(r.key)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors ${
                  !usingCustomRange && range === r.key
                    ? 'bg-white text-gray-900 shadow-sm'
                    : 'text-gray-600 hover:bg-white/60'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-xs text-gray-500">De</span>
            <input
              type="date"
              value={customFrom}
              onChange={(e) => setCustomFrom(e.target.value)}
              className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 accent-indigo-500"
            />
            <span className="text-xs text-gray-500">Até</span>
            <input
              type="date"
              value={customTo}
              onChange={(e) => setCustomTo(e.target.value)}
              className="px-2 py-1.5 text-xs border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-indigo-500 accent-indigo-500"
            />
            <button
              type="button"
              onClick={applyCustomRange}
              className="px-3 py-1.5 text-xs font-semibold text-indigo-700 bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 rounded-lg transition-colors"
            >
              Aplicar
            </button>
          </div>

          <span className="ml-2 text-xs font-semibold text-gray-500 uppercase tracking-wider">Base</span>
          <select
            value={category}
            onChange={(e) => {
              setCategory(e.target.value as MeuPainelCategory | '');
              setPage(1);
            }}
            className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-whatsapp-500"
          >
            <option value="">Todas as bases</option>
            {MEU_PAINEL_CATEGORIES.map((c) => (
              <option key={c} value={c}>{CATEGORY_LABEL[c] || c}</option>
            ))}
          </select>

          {isAdmin && adminViewAll && (
            <>
              <span className="text-xs font-semibold text-gray-500 uppercase tracking-wider">Consultor</span>
              <select
                value={adminConsultorFilter}
                onChange={(e) => {
                  setAdminConsultorFilter(e.target.value);
                  setPage(1);
                }}
                className="px-3 py-1.5 text-xs border border-gray-200 rounded-lg bg-white text-gray-700 min-w-[180px] focus:outline-none focus:ring-2 focus:ring-whatsapp-500"
              >
                <option value="">Todos os consultores</option>
                {consultorOptions.map((nome) => (
                  <option key={nome} value={nome}>
                    {nome}
                  </option>
                ))}
              </select>
            </>
          )}

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Buscar por nome, RGM, CPF, telefone, curso..."
            className="ml-auto flex-1 min-w-[200px] max-w-md px-3 py-1.5 text-xs border border-gray-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-whatsapp-500"
          />
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
          <StatCard tone="sky" Icon={Send} label="Atribuídos" value={fmtInt(stats.total_atribuido)} hint="ativação / resposta / tabulação" loading={loading} />
          <StatCard tone="indigo" Icon={Edit3} label="Tabulados" value={fmtInt(stats.total_tabulado ?? stats.total_marcado)} hint="fecharam conversa com Retido?" loading={loading} />
          <StatCard tone="emerald" Icon={CheckCircle} label="Retidos" value={fmtInt(stats.total_retido ?? stats.total_revertido)} hint={`Sim · ${fmtPct(stats.taxa_retencao ?? stats.taxa_reversao)}`} loading={loading} />
          <StatCard tone="rose" Icon={XCircle} label="Não retidos" value={fmtInt(stats.total_nao_retido ?? stats.total_confirmado)} hint="Não" loading={loading} />
          <StatCard tone="amber" Icon={HelpCircle} label="Pendentes" value={fmtInt(stats.total_pendente ?? stats.total_sem_contato)} hint="ainda sem tabulação" loading={loading} />
        </div>

        {error && (
          <div className="rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700 px-3 py-2 flex items-start gap-2">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Tabela */}
        <div className="bg-white rounded-xl border border-gray-100 shadow-sm overflow-hidden">
          <div className="px-4 py-3 border-b border-gray-100 flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-900">
              Leads para marcar
            </h3>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => {
                  setSomenteAtribuidos((v) => !v);
                  setPage(1);
                }}
                title={
                  somenteAtribuidos
                    ? 'Exibir todos os leads, com ou sem consultor'
                    : 'Exibir apenas leads com Wesley Guerreiro ou Danubia'
                }
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-semibold rounded-md border transition-colors ${
                  somenteAtribuidos
                    ? 'text-whatsapp-800 bg-whatsapp-50 border-whatsapp-200 hover:bg-whatsapp-100'
                    : 'text-gray-700 bg-white border-gray-200 hover:bg-gray-50'
                }`}
              >
                {somenteAtribuidos ? (
                  <>
                    <Eye className="w-3.5 h-3.5" />
                    Mostrar todos
                  </>
                ) : (
                  <>
                    <EyeOff className="w-3.5 h-3.5" />
                    Ocultar sem consultor
                  </>
                )}
              </button>
              <span className="text-xs text-gray-500">
                {listLoading && items.length === 0
                  ? 'Carregando…'
                  : appliedSearch
                    ? `${fmtInt(listTotal)} encontrado${listTotal === 1 ? '' : 's'}`
                    : listTotal === 0
                      ? '0 leads'
                      : `${fmtInt(rangeStart)}–${fmtInt(rangeEnd)} de ${fmtInt(listTotal)}`}
              </span>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-gray-50 text-gray-600">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Aluno</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Lead / Deal</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">RGM</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Base</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Retido?</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Tabulado por</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Tabulado em</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Estágio</th>
                  <th className="px-3 py-2 text-left font-semibold uppercase tracking-wider">Datas</th>
                  <th className="px-3 py-2 text-right font-semibold uppercase tracking-wider">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {listLoading && items.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-3 py-8 text-center text-gray-500">
                      Carregando…
                    </td>
                  </tr>
                ) : items.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-3 py-10 text-center text-gray-500">
                      {appliedSearch
                        ? 'Nenhum lead encontrado para esta busca.'
                        : 'Nenhum lead atribuído ao seu nome no período selecionado.'}
                    </td>
                  </tr>
                ) : (
                  items.map((it) => (
                    <tr key={it.response_id} className="hover:bg-gray-50/60">
                      <td className="px-3 py-2 max-w-[200px]">
                        <p className="font-medium text-gray-900 truncate" title={it.nome || ''}>
                          {it.nome || '—'}
                          {it.is_legacy && (
                            <span className="ml-1.5 inline-flex items-center px-1.5 py-0.5 rounded border border-amber-200 bg-amber-50 text-[10px] font-semibold text-amber-800">
                              Legado
                            </span>
                          )}
                        </p>
                        {it.telefone && (
                          <p className="text-[11px] text-gray-500 truncate">{it.telefone}</p>
                        )}
                        {it.contact_id && (
                          <p className="text-[10px] text-gray-400 font-mono truncate" title={it.contact_id}>
                            contact {it.contact_number ? `#${it.contact_number} · ` : ''}{it.contact_id.slice(0, 10)}…
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 max-w-[180px]">
                        {it.deal_id ? (
                          <>
                            <p className="font-mono text-gray-800 whitespace-nowrap">
                              {it.deal_number ? `#${it.deal_number}` : 'deal'}
                            </p>
                            <p className="text-[10px] text-gray-400 font-mono truncate" title={it.deal_id}>
                              {it.deal_id}
                            </p>
                            {it.deal_title && (
                              <p className="text-[11px] text-gray-500 truncate" title={it.deal_title}>
                                {it.deal_title}
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 font-mono text-gray-700 whitespace-nowrap">
                        {it.rgm || '—'}
                      </td>
                      <td className="px-3 py-2 text-gray-700 whitespace-nowrap">
                        {getMeuPainelBaseLabel(it.category, it.origem_ativacao)}
                      </td>
                      <td className="px-3 py-2 whitespace-nowrap">
                        {it.retention_outcome ? (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${RETENTION_TONE[it.retention_outcome]}`}>
                            {RETENTION_SHORT_LABEL[it.retention_outcome]}
                            {it.tabulation_answer ? ` (${it.tabulation_answer})` : ''}
                          </span>
                        ) : it.outcome ? (
                          <span className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${OUTCOME_TONE[it.outcome as OutcomeKind]}`}>
                            {it.outcome === 'revertido' ? 'Retido' : it.outcome === 'confirmado' ? 'Não retido' : OUTCOME_SHORT_LABEL[it.outcome as OutcomeKind]}
                          </span>
                        ) : (
                          <span className="text-[11px] text-gray-400 italic">pendente</span>
                        )}
                        {it.tabulation_id && (
                          <p className="text-[10px] text-gray-400 font-mono mt-0.5 truncate" title={it.tabulation_id}>
                            tab {it.tabulation_id.slice(0, 12)}…
                          </p>
                        )}
                      </td>
                      <td className="px-3 py-2 max-w-[160px]">
                        {it.tabulation_closed_by_nome || it.outcome_consultor_nome ? (
                          <>
                            <p className="text-gray-800 truncate" title={it.tabulation_closed_by_nome || it.outcome_consultor_nome || ''}>
                              {it.tabulation_closed_by_nome || it.outcome_consultor_nome}
                            </p>
                            {it.tabulation_closed_by_email && (
                              <p className="text-[10px] text-gray-400 truncate" title={it.tabulation_closed_by_email}>
                                {it.tabulation_closed_by_email}
                              </p>
                            )}
                            {it.tabulation_closed_by_user_id && (
                              <p className="text-[10px] text-gray-400 font-mono truncate" title={it.tabulation_closed_by_user_id}>
                                {it.tabulation_closed_by_user_id.slice(0, 10)}…
                              </p>
                            )}
                          </>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-gray-600 whitespace-nowrap">
                        {fmtDateTime(it.tabulation_closed_at || it.outcome_occurred_at)}
                      </td>
                      <td className="px-3 py-2 text-gray-700 max-w-[120px] truncate" title={it.tabulation_stage_name || ''}>
                        {it.tabulation_stage_name || '—'}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-gray-500 whitespace-nowrap">
                        <div>ativ. {fmtDateTime(it.activated_at)}</div>
                        <div>resp. {fmtDateTime(it.replied_at || null)}</div>
                      </td>
                      <td className="px-3 py-2 text-right whitespace-nowrap">
                        {it.crm_url ? (
                          <a
                            href={it.crm_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-md"
                          >
                            Abrir CRM
                          </a>
                        ) : (
                          <span className="text-gray-400">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {listTotal > 0 && (
            <div className="px-4 py-2.5 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 bg-gray-50/50">
              <div className="flex flex-wrap items-center gap-2 text-xs text-gray-600">
                <span>
                  Página {safePage} de {fmtInt(totalPages)}
                </span>
                <span className="text-gray-400">·</span>
                <label className="inline-flex items-center gap-1.5">
                  <span>Por página</span>
                  <select
                    value={pageSize}
                    onChange={(e) => {
                      setPageSize(Number(e.target.value) as MeuPainelPageSize);
                      setPage(1);
                    }}
                    disabled={listLoading}
                    className="px-2 py-1 text-xs border border-gray-200 rounded-md bg-white text-gray-700 focus:outline-none focus:ring-2 focus:ring-whatsapp-500"
                  >
                    {MEU_PAINEL_PAGE_SIZES.map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </label>
              </div>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={listLoading || safePage <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
                >
                  <ChevronLeft className="w-3.5 h-3.5" />
                  Anterior
                </button>
                <button
                  type="button"
                  disabled={listLoading || safePage >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-gray-700 bg-white border border-gray-200 rounded-lg hover:bg-gray-50 disabled:opacity-40"
                >
                  Próxima
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}
        </div>
      </main>

      <OutcomeMarkerModal
        open={Boolean(modalItem)}
        item={modalItem}
        consultorNome={consultorNomeParaInsert}
        onClose={() => setModalItem(null)}
        onSaved={reload}
      />

      <AssignConsultorModal
        open={Boolean(assignItem)}
        item={assignItem}
        role={identity.role || ''}
        categoria={identity.categoria}
        onClose={() => setAssignItem(null)}
        onSaved={reload}
      />

      <CreateManualLeadModal
        open={createOpen}
        defaultConsultorNome={consultorNomeParaInsert}
        isAdmin={isAdmin}
        onClose={() => setCreateOpen(false)}
        onSaved={reload}
      />
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────────

interface StatCardProps {
  tone: 'sky' | 'emerald' | 'rose' | 'amber' | 'indigo' | 'gray';
  Icon: typeof Send;
  label: string;
  value: string;
  hint?: string;
  loading?: boolean;
}

function StatCard({ tone, Icon, label, value, hint, loading }: StatCardProps) {
  const toneMap: Record<StatCardProps['tone'], string> = {
    sky: 'border-sky-200 bg-sky-50 text-sky-800',
    emerald: 'border-emerald-200 bg-emerald-50 text-emerald-800',
    rose: 'border-rose-200 bg-rose-50 text-rose-800',
    amber: 'border-amber-200 bg-amber-50 text-amber-800',
    indigo: 'border-indigo-200 bg-indigo-50 text-indigo-800',
    gray: 'border-gray-200 bg-gray-50 text-gray-800',
  };
  return (
    <div className={`rounded-lg border p-3 ${toneMap[tone]}`}>
      <div className="flex items-center gap-1.5 text-xs font-medium">
        <Icon className="w-4 h-4" />
        {label}
      </div>
      <div className={`mt-1 text-2xl font-semibold tabular-nums transition-opacity ${loading ? 'opacity-40' : ''}`}>
        {value}
      </div>
      {hint && <div className="text-[11px] opacity-80 mt-0.5">{hint}</div>}
    </div>
  );
}

export { MeuPainelPage };
