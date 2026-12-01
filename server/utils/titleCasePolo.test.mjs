import { test } from 'node:test';
import assert from 'node:assert/strict';
import { titleCasePolo } from './novoCrmStageRules.js';

test('polos novos do SIAA (30/11/2026) usam o nome da alternativa do CRM', () => {
  assert.equal(titleCasePolo('9205 - POLO SP_SÃO MATEUS (MATEO BEI)'), 'Sao mateus');
  assert.equal(titleCasePolo('9206 - POLO SP_CIDADE ADEMAR'), 'Cidade Ademar');
  assert.equal(titleCasePolo('9207 - POLO SP_VILA GUSTAVO (JD. BRASIL)'), 'Vila Gustavo');
});

test('valor já gravado no CRM continua igual (não gera atualização à toa)', () => {
  assert.equal(titleCasePolo('Sao mateus'), 'Sao mateus');
  assert.equal(titleCasePolo('Vila Gustavo'), 'Vila Gustavo');
});

test('polos antigos não mudam', () => {
  assert.equal(titleCasePolo('8932 - POLO SP_IBIRAPUERA (INDIANÓPOLIS)'), 'Ibirapuera (indianópolis)');
  assert.equal(titleCasePolo('50 - POLO SP_BARRA FUNDA'), 'Barra Funda');
  assert.equal(titleCasePolo('1876 - POLO SP_SAPOPEMBA (VILA EMA)'), 'Sapopemba (vila Ema)');
});
