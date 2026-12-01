/**
 * Sync de consultor responsável: backfill do consultor a partir do payload das respostas.
 *
 * Dois caminhos:
 *   1. POST /api/maintenance/sync-response-consultores
 *   2. setInterval a cada CRM_CONSULTOR_SYNC_INTERVAL_HOURS (default 2h)
 *
 * A leitura do campo de consultor no DataCrazy foi removida em 01/12/2026.
 * O campo `crm` segue na resposta (sempre "skipped_no_config") por compatibilidade.
 */
import { backfillResponsesMissingIdentity } from '../repositories/activationResponseRepository.js';

/**
 * @param {{ days?: number, category?: string|null }} [opts]
 */
export async function syncResponseConsultores(opts = {}) {
  const days = opts.days ?? 30;
  const category = opts.category ?? 'processos-caa';

  const backfill = await backfillResponsesMissingIdentity({ days, category });
  const crm = { scanned: 0, updated: 0, failed: 0, skipped_no_config: true };

  return {
    backfill,
    crm,
    ran_at: new Date().toISOString(),
  };
}
