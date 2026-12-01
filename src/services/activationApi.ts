import { apiAuthHeaders } from './apiAuth';
import type { CrmFonte } from './crmFonte';

async function jsonFetch<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    ...init,
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      ...apiAuthHeaders(),
      ...(init?.headers || {}),
    },
  });
  const text = await response.text();
  let data: unknown = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text };
  }
  if (!response.ok) {
    const payload = data as { error?: string; code?: string };
    const message = payload?.error || `Requisição falhou (${response.status})`;
    const err = new Error(message) as Error & { code?: string };
    if (payload?.code) err.code = payload.code;
    throw err;
  }
  return data as T;
}

export type ActivationCategory =
  | 'docs-pendentes'
  | 'financeiro'
  | 'provavel-evasao'
  | 'acessos-blackboard'
  | 'processos-caa'
  | 'aguardando-inicio'
  | 'conteudo-previo'
  | 'rematricula';

export type RematSubgrupo = 'adimplente' | 'inadimplente';

export type BbSubgrupo =
  | 'podia_e_nao_acessou'
  | 'nao_acessa_faz_tempo'
  | 'acessou_pouco';

export type ActivationTemplateTier = 'first' | 'repeat' | 'fifth';

export type ActivationTemplateConfigMap = Partial<
  Record<
    ActivationCategory,
    Partial<Record<ActivationTemplateTier, string>>
  >
>;

export interface ActivationTemplateConfigResponse {
  config: ActivationTemplateConfigMap;
}

export interface ActivationListItem {
  nome: string;
  email: string;
  telefone: string;
  rgm: string;
  cpf: string;
  polo: string;
  curso: string;
  ciclo: string;
  situacao_matricula: string;
  master_key?: string;
}

export interface ActivationListResponse {
  category?: ActivationCategory;
  total: number;
  items: ActivationListItem[];
  intersection_raw?: number;
  skipped_already_dispatched?: number;
  skipped_duplicate_key?: number;
  skipped_ciclo_divergente?: number;
  skipped_bb_limbo?: number;
  already_dispatched_in_db?: number;
  exclude_dispatched?: boolean;
  generated_at: string;
}

export type ActivationMessageTier = 'first' | 'repeat' | 'fifth';

/** Mesmos grupos dos templates: 1ª, reativação (2ª–4ª), 5ª+. */
export type ActivationStageFilter = 'all' | 'first' | 'repeat' | 'fifth';

export type ActivationResponseFilter = 'all' | 'responded' | 'not_responded';

export type ActivationResponseKind = 'click' | 'message' | 'opt_out' | 'other';

export interface CaaJanelaInfo {
  t0: string | null;
  expires_at: string | null;
  t0_source: 'data_chegada' | 'primeiro_export' | 'primeiro_envio';
  dias_tipo: 'corridos' | 'uteis';
}

export type ActivationRosterSort = 'last_dispatch_oldest' | 'last_dispatch_newest';

export interface ActivationRosterItem extends ActivationListItem {
  prior_activation_count: number;
  /** ISO timestamp do último disparo desta master_key (qualquer status='sent'). Null = nunca ativado. */
  last_dispatch_at?: string | null;
  message_tier: ActivationMessageTier;
  message_tier_label: string;
  template_name: string | null;
  template_configured: boolean;
  last_response_at?: string;
  last_response_kind?: ActivationResponseKind;
  last_response_button?: string | null;
  bb_urgency?: 'alta' | 'media' | 'normal' | 'sem_turma';
  bb_dias_apos_inicio?: number | null;
  bb_term_codigo?: string | null;
  bb_subgrupo?: BbSubgrupo;
  remat_subgrupo?: RematSubgrupo;
  remat_ciclo_origem?: string;
  dias_ate_inicio?: number | null;
  caa_janela?: CaaJanelaInfo | null;
}

export interface ActivationRosterResponse {
  category: ActivationCategory;
  total: number;
  total_unfiltered?: number;
  activation_stage?: ActivationStageFilter;
  sort?: ActivationRosterSort | null;
  /** Quantos leads "nunca ativados" foram escondidos por causa do sort. */
  sort_hidden_unactivated?: number;
  items: ActivationRosterItem[];
  offset: number;
  limit: number;
  generated_at: string;
  /** Quantos alunos ficaram fora da fila BB porque a turma deles ainda não começou. */
  skipped_bb_limbo?: number;
  skipped_ciclo_divergente?: number;
  bb_urgency_counts?: { alta: number; media: number; normal: number; sem_turma: number };
  bb_subgrupo_counts?: {
    podia_e_nao_acessou: number;
    nao_acessa_faz_tempo: number;
    acessou_pouco: number;
  };
  remat_subgrupo_counts?: {
    adimplente: number;
    inadimplente: number;
  };
  /** Ciclos distintos presentes no snapshot de matriculados (antes do filtro de ciclo). */
  available_ciclos?: string[];
  /** Contagem de alunos por ciclo na fila completa (antes de qualquer filtro). */
  counts_by_ciclo?: Record<string, number>;
  /** Aviso operacional (ex.: base auxiliar ausente). */
  warning?: string;
}

export interface ActivationRosterKeysResponse {
  category: ActivationCategory;
  total: number;
  master_keys: string[];
  activation_stage: ActivationStageFilter;
  response_filter: ActivationResponseFilter;
  sort?: ActivationRosterSort | null;
  generated_at: string;
}

export interface ActivationBatchNotFoundItem extends ActivationListItem {
  message_tier?: ActivationMessageTier;
  template_name?: string | null;
}

export interface ActivationBatchResponse {
  category: ActivationCategory;
  processed: number;
  sent: number;
  not_found: number;
  failed: number;
  skipped: number;
  not_found_items: ActivationBatchNotFoundItem[];
  results: Array<
    ActivationRosterItem & {
      status: string;
      error?: string;
    }
  >;
  message?: string | null;
}

export interface ActivationJobProgress {
  jobId: string;
  category: ActivationCategory;
  status: 'running' | 'completed' | 'failed' | 'cancelled';
  total: number;
  processed: number;
  sent: number;
  failed: number;
  not_found: number;
  skipped: number;
  scanned: number | null;
  pages: number | null;
  chunk_index?: number | null;
  chunk_total?: number | null;
  chunk_size?: number | null;
  status_message?: string | null;
  phase?: 'lookup' | 'prefetch' | 'sending' | string | null;
  lookup_local?: number | null;
  lookup_api_pending?: number | null;
  prefetch_done?: number | null;
  prefetch_total?: number | null;
  cancel_requested?: boolean;
  started_at: string;
  finished_at: string | null;
  result: ActivationBatchResponse | null;
  error: string | null;
}

export const activationApi = {
  getTemplateConfig() {
    return jsonFetch<ActivationTemplateConfigResponse>('/api/activation/template-config');
  },

  warmRoster(category: ActivationCategory) {
    return jsonFetch<{ ok: boolean; warming: boolean; category: string }>(
      `/api/activation/${category}/warm`,
      { method: 'POST', body: '{}' }
    );
  },

  setTemplateConfig(
    category: ActivationCategory,
    patch: Partial<Record<ActivationTemplateTier, string | null>>
  ) {
    return jsonFetch<ActivationTemplateConfigResponse & { ok: boolean }>(
      `/api/activation/template-config/${category}`,
      {
        method: 'PUT',
        body: JSON.stringify(patch),
      }
    );
  },

  list(category: ActivationCategory, opts?: { includeSent?: boolean }) {
    const q = opts?.includeSent ? '?include_sent=true' : '';
    return jsonFetch<ActivationListResponse>(`/api/activation/${category}/list${q}`);
  },

  markDispatched(
    category: ActivationCategory,
    opts?: { masterKeys?: string[]; markAllEligible?: boolean }
  ) {
    return jsonFetch<{ category: string; registered: number; keys_submitted: number }>(
      `/api/activation/${category}/mark-dispatched`,
      {
        method: 'POST',
        body: JSON.stringify({
          master_keys: opts?.masterKeys,
          mark_all_eligible: opts?.markAllEligible ?? false,
        }),
      }
    );
  },

  roster(
    category: ActivationCategory,
    opts?: {
      limit?: number;
      offset?: number;
      activationStage?: ActivationStageFilter;
      bbSubgrupo?: BbSubgrupo | 'all';
      rematSubgrupo?: RematSubgrupo | 'all';
      ciclo?: string;
      responseFilter?: ActivationResponseFilter;
      sort?: ActivationRosterSort | null;
      search?: string;
    }
  ) {
    const params = new URLSearchParams();
    if (opts?.limit != null) params.set('limit', String(opts.limit));
    if (opts?.offset != null) params.set('offset', String(opts.offset));
    if (opts?.search?.trim()) params.set('search', opts.search.trim());
    if (opts?.activationStage && opts.activationStage !== 'all') {
      params.set('activation_stage', opts.activationStage);
    }
    if (opts?.bbSubgrupo && opts.bbSubgrupo !== 'all') {
      params.set('bb_subgrupo', opts.bbSubgrupo);
    }
    if (opts?.rematSubgrupo && opts.rematSubgrupo !== 'all') {
      params.set('remat_subgrupo', opts.rematSubgrupo);
    }
    if (opts?.ciclo) {
      params.set('ciclo', opts.ciclo);
    }
    if (opts?.responseFilter && opts.responseFilter !== 'all') {
      params.set('responseFilter', opts.responseFilter);
    }
    if (opts?.sort) {
      params.set('sort', opts.sort);
    }
    const q = params.toString() ? `?${params}` : '';
    return jsonFetch<ActivationRosterResponse>(`/api/activation/${category}/roster${q}`);
  },

  rosterKeys(
    category: ActivationCategory,
    opts?: {
      activationStage?: ActivationStageFilter;
      bbSubgrupo?: BbSubgrupo | 'all';
      rematSubgrupo?: RematSubgrupo | 'all';
      ciclo?: string;
      responseFilter?: ActivationResponseFilter;
      sort?: ActivationRosterSort | null;
      search?: string;
    }
  ) {
    const params = new URLSearchParams();
    if (opts?.activationStage && opts.activationStage !== 'all') {
      params.set('activation_stage', opts.activationStage);
    }
    if (opts?.bbSubgrupo && opts.bbSubgrupo !== 'all') {
      params.set('bb_subgrupo', opts.bbSubgrupo);
    }
    if (opts?.rematSubgrupo && opts.rematSubgrupo !== 'all') {
      params.set('remat_subgrupo', opts.rematSubgrupo);
    }
    if (opts?.ciclo) {
      params.set('ciclo', opts.ciclo);
    }
    if (opts?.responseFilter && opts.responseFilter !== 'all') {
      params.set('responseFilter', opts.responseFilter);
    }
    if (opts?.sort) {
      params.set('sort', opts.sort);
    }
    if (opts?.search?.trim()) {
      params.set('search', opts.search.trim());
    }
    const q = params.toString() ? `?${params}` : '';
    return jsonFetch<ActivationRosterKeysResponse>(`/api/activation/${category}/roster/keys${q}`);
  },

  /** A URL mantém o nome histórico "run-datacrazy-batch" (compatibilidade); aplica a tag no Novo CRM. */
  runActivationBatch(
    category: ActivationCategory,
    opts?: {
      limit?: number;
      masterKeys?: string[];
      operatorNome?: string;
      crmFonte?: CrmFonte;
    }
  ) {
    const body: Record<string, unknown> = { limit: opts?.limit ?? 0 };
    if (Array.isArray(opts?.masterKeys) && opts!.masterKeys!.length > 0) {
      body.master_keys = opts!.masterKeys;
    }
    if (opts?.operatorNome) {
      body.operator_nome = opts.operatorNome;
    }
    if (opts?.crmFonte) {
      body.crm_fonte = opts.crmFonte;
    }
    return jsonFetch<ActivationBatchResponse>(`/api/activation/${category}/run-datacrazy-batch`, {
      method: 'POST',
      body: JSON.stringify(body),
    });
  },

  runActivationBatchAsync(
    category: ActivationCategory,
    opts?: {
      masterKeys?: string[];
      operatorNome?: string;
      crmFonte?: CrmFonte;
    }
  ): Promise<{ jobId: string; status: 'running' }> {
    const body: Record<string, unknown> = { limit: 0 };
    if (Array.isArray(opts?.masterKeys) && opts!.masterKeys!.length > 0) {
      body.master_keys = opts!.masterKeys;
    }
    if (opts?.operatorNome) {
      body.operator_nome = opts.operatorNome;
    }
    if (opts?.crmFonte) {
      body.crm_fonte = opts.crmFonte;
    }
    return jsonFetch<{ jobId: string; status: 'running' }>(
      `/api/activation/${category}/run-datacrazy-batch?async=1`,
      { method: 'POST', body: JSON.stringify(body) }
    );
  },

  getJobProgress(jobId: string): Promise<ActivationJobProgress> {
    return jsonFetch<ActivationJobProgress>(`/api/activation/jobs/${jobId}/progress`);
  },

  cancelJob(jobId: string): Promise<{ ok: boolean; jobId: string }> {
    return jsonFetch<{ ok: boolean; jobId: string }>(`/api/activation/jobs/${jobId}/cancel`, {
      method: 'POST',
    });
  },

  async downloadNotFoundCsv(category: ActivationCategory, items: ActivationBatchNotFoundItem[]) {
    const res = await fetch(`/api/activation/${category}/not-found-export.csv`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'text/csv' },
      body: JSON.stringify({ items }),
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(t || `Falha ao gerar CSV (${res.status})`);
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `ativacao-${category}-nao-encontrados.csv`;
    a.click();
    URL.revokeObjectURL(url);
  },

  exportCsvUrl(category: ActivationCategory, opts?: { includeSent?: boolean }) {
    const q = opts?.includeSent ? '?include_sent=true' : '';
    return `/api/activation/${category}/export.csv${q}`;
  },

  /** @deprecated use exportCsvUrl('docs-pendentes') */
  docsPendentesExportCsvUrl() {
    return this.exportCsvUrl('docs-pendentes');
  },
};
