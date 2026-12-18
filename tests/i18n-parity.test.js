import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { ROOT } from '../src/config.js';

const EN_PATH = path.join(ROOT, 'public', 'locales', 'en.json');
const AR_PATH = path.join(ROOT, 'public', 'locales', 'ar.json');
const JS_DIR = path.join(ROOT, 'public', 'js');

function flattenKeys(obj, prefix = '') {
  const result = {};
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (value && typeof value === 'object' && !Array.isArray(value)) {
      Object.assign(result, flattenKeys(value, fullKey));
    } else {
      result[fullKey] = value;
    }
  }
  return result;
}

function extractPlaceholders(str) {
  const matches = String(str).match(/\{[a-zA-Z0-9_]+\}/g) ?? [];
  return [...new Set(matches)].sort();
}

describe('i18n locale parity & XSS hygiene', () => {
  it('maintains 100% key parity and matching placeholders between en.json and ar.json', () => {
    const en = JSON.parse(fs.readFileSync(EN_PATH, 'utf8'));
    const ar = JSON.parse(fs.readFileSync(AR_PATH, 'utf8'));

    const enFlat = flattenKeys(en);
    const arFlat = flattenKeys(ar);

    const enKeys = Object.keys(enFlat).sort();
    const arKeys = Object.keys(arFlat).sort();

    assert.deepEqual(arKeys, enKeys);

    for (const key of enKeys) {
      assert.equal(typeof enFlat[key], 'string', `en key ${key} must be string`);
      assert.equal(typeof arFlat[key], 'string', `ar key ${key} must be string`);
      assert.ok(enFlat[key].trim().length > 0, `en key ${key} must not be empty`);
      assert.ok(arFlat[key].trim().length > 0, `ar key ${key} must not be empty`);
      assert.deepEqual(
        extractPlaceholders(arFlat[key]),
        extractPlaceholders(enFlat[key]),
        `placeholders must match for key ${key}`,
      );
    }
  });

  it('uses zero innerHTML / outerHTML / insertAdjacentHTML sinks in public/js/', () => {
    const files = fs.readdirSync(JS_DIR).filter((f) => f.endsWith('.js'));
    assert.ok(files.length >= 6);
    for (const file of files) {
      const source = fs.readFileSync(path.join(JS_DIR, file), 'utf8');
      assert.equal(/\binnerHTML\b/.test(source), false, `${file} must not use innerHTML`);
      assert.equal(/\bouterHTML\b/.test(source), false, `${file} must not use outerHTML`);
      assert.equal(/\binsertAdjacentHTML\b/.test(source), false, `${file} must not use insertAdjacentHTML`);
    }
  });
});
