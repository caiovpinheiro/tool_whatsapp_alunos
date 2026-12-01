import { whatsappClient } from './whatsappClient.js';

/**
 * Provider único de envio de mensagens: WhatsApp Cloud API (Meta).
 *
 * MESSAGES_PROVIDER=datacrazy é um valor legado (DataCrazy removido em 01/12/2026):
 * é tratado como "whatsapp" com um aviso no log, para não derrubar envios se o
 * valor antigo ainda estiver no ambiente.
 *
 * Argumentos: { phone, templateName, language, variables, templateComponents }
 */

let warnedLegacyProvider = false;

export function getMessagesProviderName() {
  const raw = (process.env.MESSAGES_PROVIDER || 'whatsapp').toLowerCase();
  if (raw === 'datacrazy') {
    if (!warnedLegacyProvider) {
      warnedLegacyProvider = true;
      console.warn(
        '[messagingProvider] MESSAGES_PROVIDER=datacrazy é legado (DataCrazy removido); usando whatsapp. Atualize o ambiente.'
      );
    }
    return 'whatsapp';
  }
  return raw;
}

export async function sendTemplateMessage(params) {
  const provider = getMessagesProviderName();
  if (provider === 'whatsapp' || provider === 'meta' || provider === 'cloud') {
    return whatsappClient.sendTemplateMessage(params);
  }
  const err = new Error(`MESSAGES_PROVIDER inválido: "${provider}" (esperado "whatsapp")`);
  err.status = 500;
  throw err;
}

export const messagingProvider = {
  getName: getMessagesProviderName,
  sendTemplateMessage,
};
