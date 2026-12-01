/**
 * Fonte operacional do CRM: sempre Novo CRM (DataCrazy removido em 01/12/2026).
 * Mantido como módulo único para que o front e o servidor falem o mesmo valor em `crm_fonte`.
 */

export type CrmFonte = 'novo_crm';

export const CRM_FONTE: CrmFonte = 'novo_crm';

export function readCrmFonte(): CrmFonte {
  return CRM_FONTE;
}

export function crmFonteLabel(): string {
  return 'Novo CRM';
}
