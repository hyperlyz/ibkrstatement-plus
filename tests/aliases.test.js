import test from 'node:test';
import assert from 'node:assert/strict';
import { etfAliasZh, institutionAliasZh, resolveInstitutionQuery, securityAliasZh } from '../src/aliases.js';

test('resolves Chinese aliases for institutions by CIK and name', () => {
  assert.equal(institutionAliasZh('0001067983', 'BERKSHIRE HATHAWAY INC'), '伯克希尔·哈撒韦');
  assert.equal(institutionAliasZh('1350694', ''), '桥水基金');
  assert.equal(institutionAliasZh('', 'SCION ASSET MANAGEMENT LLC'), '赛恩资本');
  assert.equal(institutionAliasZh('', 'HHLR ADVISORS, LTD.'), '高瓴资本');
  assert.equal(institutionAliasZh('0000000000', 'UNKNOWN FUND LP'), '');
});

test('resolves Chinese aliases for holdings by CUSIP, ticker and normalized name', () => {
  assert.equal(securityAliasZh({ cusip: '037833100' }), '苹果');
  assert.equal(securityAliasZh({ ticker: 'tsla' }), '特斯拉');
  assert.equal(securityAliasZh({ name: 'MICROSOFT CORP' }), '微软');
  assert.equal(securityAliasZh({ name: 'NVIDIA CORPORATION' }), '英伟达');
  assert.equal(securityAliasZh({ name: 'COCA COLA CO' }), '可口可乐');
  assert.equal(securityAliasZh({ name: 'BERKSHIRE HATHAWAY INC' }), '伯克希尔·哈撒韦');
  assert.equal(securityAliasZh({ name: 'SPDR S&P 500 ETF TRUST' }), '标普500 ETF');
  assert.equal(securityAliasZh({ cusip: '000000000', ticker: 'ZZZZ', name: 'UNKNOWN CORP' }), '');
});

test('resolves ETF fund aliases and Chinese institution search queries', () => {
  assert.equal(etfAliasZh('arkk'), '方舟创新ETF');
  assert.equal(etfAliasZh('spy'), 'SPDR标普500ETF');
  assert.equal(etfAliasZh('DIA'), 'SPDR道琼斯工业平均ETF');
  assert.equal(etfAliasZh('NOPE'), '');
  assert.equal(resolveInstitutionQuery('桥水'), 'BRIDGEWATER');
  assert.equal(resolveInstitutionQuery('伯克希尔'), 'BERKSHIRE HATHAWAY');
  assert.equal(resolveInstitutionQuery('Bridgewater'), 'Bridgewater');
  assert.equal(resolveInstitutionQuery('未知机构'), '未知机构');
});
