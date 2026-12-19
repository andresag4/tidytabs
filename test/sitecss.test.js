import { test } from 'node:test';
import assert from 'node:assert/strict';
import { siteKey, findSiteKey, originPatterns, PRESETS } from '../src/sitecss.js';

test('siteKey: drops www. and lowercases', () => {
  assert.equal(siteKey('WWW.Shein.com.mx'), 'shein.com.mx');
  assert.equal(siteKey('m.shein.com.mx'), 'm.shein.com.mx');
  assert.equal(siteKey(undefined), '');
});

test('findSiteKey: exact host, subdomain, most specific wins, no partial-label match', () => {
  const keys = ['shein.com.mx', 'us.shein.com.mx', 'ein.com.mx'];
  assert.equal(findSiteKey(keys, 'www.shein.com.mx'), 'shein.com.mx');
  assert.equal(findSiteKey(keys, 'm.shein.com.mx'), 'shein.com.mx');
  assert.equal(findSiteKey(keys, 'us.shein.com.mx'), 'us.shein.com.mx');
  assert.equal(findSiteKey(['shein.com.mx'], 'notshein.com.mx'), null);
});

test('originPatterns: covers the host and its subdomains', () => {
  assert.deepEqual(originPatterns('shein.com.mx'), ['*://shein.com.mx/*', '*://*.shein.com.mx/*']);
});

test('PRESETS: shein preset exists', () => {
  assert.match(PRESETS['shein.com.mx'], /crop-image-container__img/);
});
