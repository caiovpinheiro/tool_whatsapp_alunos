import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Zap, Loader2, CheckCircle2 } from 'lucide-react';
import {
  activationApi,
  type ActivationCategory,
  type ActivationBatchNotFoundItem,
} from '../services/activationApi';
import { readConsultorIdentity } from '../services/meuPainelApi';
import { CRM_FONTE } from '../services/crmFonte';
import { LoadingOverlay } from './LoadingOverlay';

interface Props {
  category: ActivationCategory;
  label: string;
  /** Total da interseção no painel (Relatórios). */
  total: number;
  /** Após disparo ou marcar ativados — atualiza tabela. */
  onFilaChanged?: () => void;
  /** master_keys selecionados na tabela. Se houver, o botão dispara só pra eles. */
  selectedMasterKeys?: string[];
  /** Chamado após disparo bem sucedido (limpa seleção). */
  onClearSelection?: () => void;
}

const CATEGORY_LABEL: Record<ActivationCategory, string> = {
  'docs-pendentes': 'Documentos pendentes',
  financeiro: 'Inadimplentes / mensalidade em aberto',
  'provavel-evasao': 'Provável evasão (faixa de risco)',
  'acessos-blackboard': 'Sem acesso BB (fora do export)',
  'processos-caa': 'CAA cancelamento',
  'aguardando-inicio': 'Aguardando início da turma (pré-engajamento)',
  'conteudo-previo': 'Conteúdo prévio liberado',
  rematricula: 'Rematrícula (2026/1 → 2026/2)',
};

export function ActivationListActions({
  category,
  label,
  total,
  onFilaChanged,
  selectedMasterKeys,
  onClearSelection,
}: Props) {
  const selectedCount = selectedMasterKeys?.length ?? 0;
  const hasSelection = selectedCount > 0;
  const consultorNome = useMemo(() => readConsultorIdentity().nome ?? undefined, []);
  const crmFonte = CRM_FONTE;
  const [running, setRunning] = useState(false);
  const [overlayMinimized, setOverlayMinimized] = useState(false);
  const eligible = total;
  const [progress, setProgress] = useState<{
    processed: number;
    total: number;
    percent: number;
    stats?: string;
    inPrefetch?: boolean;
    phase?: string;
  } | null>(null);
  const pollingRef = useRef<number | null>(null);
  const jobIdRef = useRef<string | null>(null);
  const consecutiveErrorsRef = useRef(0);

  const stopPolling = useCallback(() => {
    if (pollingRef.current != null) {
      window.clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
  }, []);

  useEffect(() => stopPolling, [stopPolling]);

  useEffect(() => {
    if (!running) setOverlayMinimized(false);
  }, [running]);
  const [marking, setMarking] = useState(false);
  const [batch, setBatch] = useState<{
    sent: number;
    not_found: number;
    failed: number;
    skipped: number;
    processed: number;
  } | null>(null);
  const [notFoundItems, setNotFoundItems] = useState<ActivationBatchNotFoundItem[]>([]);
  const [error, setError] = useState<string | null>(null);

  const runSearchAndActivate = useCallback(async () => {
    const targetCount = hasSelection ? selectedCount : eligible;
    if (!targetCount) return;
    const confirmMsg = hasSelection
      ? `Aplicar tag de ativação (Novo CRM) em ${selectedCount.toLocaleString('pt-BR')} selecionado(s) em «${CATEGORY_LABEL[category]}»?\n\nNão envia WhatsApp — só taggea contact/deal no CRM EduIT.`
      : `Aplicar tag de ativação (Novo CRM) em até ${eligible.toLocaleString('pt-BR')} pessoa(s) em «${CATEGORY_LABEL[category]}»?\n\nNão envia WhatsApp — só taggea no CRM EduIT. Quem não for encontrado entra na lista para CSV.`;
    const ok = window.confirm(confirmMsg);
    if (!ok) return;

    setRunning(true);
    setError(null);
    setBatch(null);
    setNotFoundItems([]);
    setProgress({ processed: 0, total: 0, percent: 0 });
    consecutiveErrorsRef.current = 0;

    try {
      const { jobId } = await activationApi.runActivationBatchAsync(
        category,
        hasSelection
          ? { masterKeys: selectedMasterKeys, operatorNome: consultorNome, crmFonte }
          : { operatorNome: consultorNome, crmFonte }
      );
      jobIdRef.current = jobId;

      pollingRef.current = window.setInterval(async () => {
        try {
          const job = await activationApi.getJobProgress(jobId);
          consecutiveErrorsRef.current = 0;
          const inPrefetch =
            (job.prefetch_total ?? 0) > 0 &&
            (job.prefetch_done ?? 0) < (job.prefetch_total ?? 0);
          const phase =
            job.phase ??
            (inPrefetch ? 'prefetch' : job.processed > 0 ? 'sending' : 'lookup');
          const percent = inPrefetch
            ? Math.min(
                100,
                Math.round(((job.prefetch_done ?? 0) / (job.prefetch_total ?? 1)) * 100)
              )
            : job.total > 0
              ? Math.min(100, Math.round((job.processed / job.total) * 100))
              : 0;
          const chunkLabel =
            job.chunk_total && job.chunk_total > 1
              ? ` · bloco ${job.chunk_index ?? '?'}/${job.chunk_total}`
              : '';
          const statsLine = job.status_message
            ? job.status_message
            : `${job.sent} tagueados · ${job.not_found} não encontrados · ${job.failed} falhas${chunkLabel}`;
          setProgress({
            processed: inPrefetch ? (job.prefetch_done ?? 0) : job.processed,
            total: inPrefetch ? (job.prefetch_total ?? 0) : job.total,
            percent,
            stats: statsLine,
            inPrefetch,
            phase,
          });

          if (job.status === 'completed' && job.result) {
            stopPolling();
            const result = job.result;
            setBatch({
              sent: result.sent,
              not_found: result.not_found,
              failed: result.failed,
              skipped: result.skipped,
              processed: result.processed,
            });
            setNotFoundItems(result.not_found_items ?? []);
            onFilaChanged?.();
            if (hasSelection) onClearSelection?.();
            setRunning(false);
            setProgress(null);
            jobIdRef.current = null;
          } else if (job.status === 'cancelled') {
            stopPolling();
            setError(job.error || 'Disparo cancelado');
            if (job.result) {
              const result = job.result;
              setBatch({
                sent: result.sent ?? 0,
                not_found: result.not_found ?? 0,
                failed: result.failed ?? 0,
                skipped: result.skipped ?? 0,
                processed: result.processed ?? 0,
              });
            }
            setRunning(false);
            setProgress(null);
            jobIdRef.current = null;
          } else if (job.status === 'failed') {
            stopPolling();
            setError(job.error || 'Erro ao processar disparo');
            setRunning(false);
            setProgress(null);
            jobIdRef.current = null;
          }
        } catch {
          consecutiveErrorsRef.current += 1;
          if (consecutiveErrorsRef.current >= 3) {
            stopPolling();
            setError(
              'Conexão perdida durante o disparo. O envio pode ter continuado — verifique os relatórios.'
            );
            setRunning(false);
            setProgress(null);
          }
        }
      }, 2000) as unknown as number;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao iniciar disparo');
      setRunning(false);
      setProgress(null);
    }
  }, [category, eligible, hasSelection, selectedCount, selectedMasterKeys, onFilaChanged, onClearSelection, stopPolling, consultorNome, crmFonte]);

  const cancelRunningJob = useCallback(async () => {
    const id = jobIdRef.current;
    if (!id) return;
    const ok = window.confirm('Interromper o disparo? O bloco atual termina; os próximos blocos não iniciam.');
    if (!ok) return;
    try {
      await activationApi.cancelJob(id);
      setProgress((p) =>
        p ? { ...p, stats: 'Cancelando após o lote em andamento…' } : p
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Falha ao cancelar');
    }
  }, []);

  const downloadNotFoundCsv = useCallback(async () => {
    if (!notFoundItems.length) return;
    setError(null);
    try {
      await activationApi.downloadNotFoundCsv(category, notFoundItems);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao baixar CSV');
    }
  }, [category, notFoundItems]);

  const downloadListCsv = useCallback(async () => {
    if (!eligible) return;
    setError(null);
    try {
      const res = await fetch(activationApi.exportCsvUrl(category, { includeSent: true }));
      if (!res.ok) {
        const t = await res.text();
        throw new Error(t || `Falha ao baixar (${res.status})`);
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `ativacao-${category}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao baixar lista');
    }
  }, [category, eligible]);

  const markAllWithoutDownload = useCallback(async () => {
    if (!eligible) return;
    const ok = window.confirm(
      `Marcar ${eligible.toLocaleString('pt-BR')} pessoa(s) como já ativadas em «${CATEGORY_LABEL[category]}»?\n\n` +
        'Use só se ativou por outro canal. O histórico de mensagens (1ª, 5ª…) continua no banco.'
    );
    if (!ok) return;
    setMarking(true);
    setError(null);
    try {
      await activationApi.markDispatched(category, { markAllEligible: true });
      onFilaChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Erro ao registrar ativação');
    } finally {
      setMarking(false);
    }
  }, [category, eligible, onFilaChanged]);

  const batchEstimate = hasSelection
    ? selectedCount
    : running && progress?.total
      ? progress.total
      : eligible;
  // ~100 leads/min; lotes >500 rodam em blocos automáticos no servidor.
  const chunkSize = 500;
  const estMinutes =
    batchEstimate > chunkSize
      ? Math.ceil(batchEstimate / 80)
      : Math.min(Math.max(Math.ceil(batchEstimate / 100), 2), 15);

  return (
    <div className="mt-3 pt-3 border-t border-gray-200 space-y-2">
      <p className="text-xs font-semibold text-gray-700 dark:text-slate-300 flex items-center gap-1">
        <Zap className="w-3.5 h-3.5" />
        Ativação — {label}
        <span className="ml-1 font-normal text-[10px] text-sky-700 dark:text-sky-300">
          (Novo CRM · tag)
        </span>
      </p>
      <p className="text-[10px] text-gray-600 dark:text-slate-400 leading-snug">
        <strong className="text-gray-900 dark:text-slate-100 font-semibold">{eligible.toLocaleString('pt-BR')}</strong> na interseção
        (matrícula × base, conforme Relatórios). A tabela abaixo pode levar ~1 min na 1ª abertura.
      </p>
      <p className="text-[10px] text-gray-600 dark:text-slate-400 leading-snug">
        Fonte <strong className="text-gray-900 dark:text-slate-100 font-semibold">Novo CRM</strong>: o
        botão aplica a tag de ativação no contact (e no deal quando houver), sem WhatsApp. Campanhas
        de mensagem ficam no CRM EduIT.
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={marking || eligible === 0}
          onClick={() => void downloadListCsv()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800/60 border border-gray-200 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-50"
        >
          <Download className="w-3 h-3" />
          Baixar lista (CSV)
        </button>
        <button
          type="button"
          disabled={running || (hasSelection ? selectedCount === 0 : eligible === 0)}
          onClick={() => void runSearchAndActivate()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-white bg-whatsapp-600 rounded-lg hover:bg-whatsapp-700 disabled:opacity-50"
        >
          {running ? <Loader2 className="w-3 h-3 animate-spin" /> : <Zap className="w-3 h-3" />}
          {hasSelection ? `Ativar (tag) (${selectedCount})` : 'Ativar (tag)'}
        </button>
        {hasSelection && (
          <button
            type="button"
            onClick={() => onClearSelection?.()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800/60 border border-gray-200 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800"
          >
            Limpar seleção
          </button>
        )}
        {notFoundItems.length > 0 && (
          <button
            type="button"
            onClick={() => void downloadNotFoundCsv()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 rounded-lg hover:bg-amber-100"
          >
            <Download className="w-3 h-3" />
            CSV não encontrados ({notFoundItems.length.toLocaleString('pt-BR')})
          </button>
        )}
        <button
          type="button"
          disabled={marking || eligible === 0}
          onClick={() => void markAllWithoutDownload()}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-medium text-gray-700 dark:text-slate-200 bg-white dark:bg-slate-800/60 border border-gray-200 dark:border-slate-700 rounded-lg hover:bg-gray-50 dark:hover:bg-slate-800 disabled:opacity-50"
          title="Use depois de enviar mensagens por outro canal"
        >
          {marking ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <CheckCircle2 className="w-3 h-3" />
          )}
          Registrar como ativados
        </button>
      </div>
      <LoadingOverlay
        open={running && !overlayMinimized}
        title={`Disparando campanha — ${CATEGORY_LABEL[category]}`}
        subtitle="Índice local (cache) → Novo CRM → tag de ativação."
        hint={`Pode levar até ${estMinutes} min em filas grandes. Você pode minimizar — a operação continua em segundo plano.`}
        stages={[
          'Índice local (cache)',
          'Consulta no Novo CRM',
          'Aplicando tags de ativação',
        ]}
        currentStageIndex={
          progress?.phase === 'lookup'
            ? 0
            : progress?.phase === 'prefetch' || progress?.inPrefetch
              ? 1
              : progress?.phase === 'sending' || (progress && progress.processed > 0)
                ? 2
                : 0
        }
        onClose={() => setOverlayMinimized(true)}
        onCancel={running ? () => void cancelRunningJob() : undefined}
        progress={progress ?? undefined}
      />
      {batch && !running && (
        <p className="text-[10px] text-emerald-700">
          Concluído:{' '}
          {`${batch.sent.toLocaleString('pt-BR')} tagueado(s)`}
          , {batch.not_found.toLocaleString('pt-BR')} não encontrada(s),{' '}
          {batch.failed.toLocaleString('pt-BR')} falha(s), {batch.skipped.toLocaleString('pt-BR')}{' '}
          ignorada(s)
          {' (já tagueado / fora da fila)'}
        </p>
      )}
      {error && <p className="text-[10px] text-rose-600">{error}</p>}
    </div>
  );
}
