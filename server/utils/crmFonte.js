/**
 * Fonte operacional do CRM: sempre Novo CRM (DataCrazy removido em 01/12/2026).
 * `normalizeCrmFonte` ignora o valor recebido e devolve 'novo_crm', para que
 * clientes antigos que ainda mandem crm_fonte=datacrazy continuem funcionando.
 *
 * Env:
 *   NOVO_CRM_ENABLED=1
 *   NOVO_CRM_API_BASE_URL=https://integrations.bwipo.com
 *   NOVO_CRM_API_TOKEN=eduit_...
 *   NOVO_CRM_DATABASE_URL=postgres://...  (leitura Painel / campanhas)
 */

export const CRM_FONTES = Object.freeze(['novo_crm']);

/**
 * @param {unknown} _raw
 * @returns {'novo_crm'}
 */
export function normalizeCrmFonte(_raw) {
  return 'novo_crm';
}

/** Pronto pra leitura do Painel (Postgres do CRM). */
export function isNovoCrmConfigured() {
  const enabled = String(process.env.NOVO_CRM_ENABLED || '').trim() === '1';
  const hasUrl = Boolean(String(process.env.NOVO_CRM_DATABASE_URL || '').trim());
  return enabled && hasUrl;
}

/** Pronto pra escrita via API (tag no deal). */
export function isNovoCrmApiConfigured() {
  const enabled = String(process.env.NOVO_CRM_ENABLED || '').trim() === '1';
  const hasToken = Boolean(String(process.env.NOVO_CRM_API_TOKEN || '').trim());
  return enabled && hasToken;
}

/**
 * @param {'novo_crm'} [_fonte]
 * @returns {{ ok: true } | { ok: false, status: number, error: string }}
 */
export function assertCrmFonteReady(_fonte) {
  if (isNovoCrmConfigured() || isNovoCrmApiConfigured()) return { ok: true };
  return {
    ok: false,
    status: 503,
    error:
      'Novo CRM não configurado. Defina NOVO_CRM_ENABLED=1 e NOVO_CRM_API_TOKEN / NOVO_CRM_DATABASE_URL.',
  };
}
