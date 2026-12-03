import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseVersion,
  compareVersions,
  compareBuilds,
  checkForUpdate,
  shouldPrompt,
  isSha256Hex,
  type Version,
} from '../src/release-check.ts';

const v = (text: string): Version => {
  const parsed = parseVersion(text);
  assert.ok(parsed, `expected "${text}" to parse`);
  return parsed;
};

describe('parseVersion', () => {
  test('full version', () => {
    assert.deepEqual(parseVersion('1.2.3'), { major: 1, minor: 2, patch: 3, prerelease: [] });
  });
  test('leading v and surrounding spaces', () => {
    assert.deepEqual(parseVersion('  v2.0.10 '), { major: 2, minor: 0, patch: 10, prerelease: [] });
  });
  test('short forms fill missing parts with zero', () => {
    assert.deepEqual(parseVersion('1'), { major: 1, minor: 0, patch: 0, prerelease: [] });
    assert.deepEqual(parseVersion('1.3'), { major: 1, minor: 3, patch: 0, prerelease: [] });
  });
  test('pre-release identifiers, numeric ones as numbers', () => {
    assert.deepEqual(v('1.4.0-beta.2').prerelease, ['beta', 2]);
    assert.deepEqual(v('1.4.0-rc.1.x-y').prerelease, ['rc', 1, 'x-y']);
  });
  test('build metadata is accepted and dropped', () => {
    assert.deepEqual(parseVersion('1.0.0+build.7'), { major: 1, minor: 0, patch: 0, prerelease: [] });
    assert.deepEqual(v('1.0.0-alpha+001').prerelease, ['alpha']);
  });
  for (const bad of ['', 'abc', '1.2.3.4', '01.2.3', '1.02.3', '1.2.3-', '1.2.3-beta..1', '1.2.3-01', '-1.2.3', '1.2.x', 'V1.2.3']) {
    test(`rejects ${JSON.stringify(bad)}`, () => {
      assert.equal(parseVersion(bad), null);
    });
  }
  test('rejects numbers too large to compare exactly', () => {
    assert.equal(parseVersion('99999999999999999999.0.0'), null);
  });
});

describe('compareVersions', () => {
  const ordered = [
    '1.0.0-alpha',
    '1.0.0-alpha.1',
    '1.0.0-alpha.beta',
    '1.0.0-beta',
    '1.0.0-beta.2',
    '1.0.0-beta.11',
    '1.0.0-rc.1',
    '1.0.0',
    '1.0.1',
    '1.2.0',
    '1.10.0',
    '2.0.0',
  ];
  test('SemVer 2.0.0 precedence example order', () => {
    for (let i = 0; i < ordered.length - 1; i++) {
      assert.equal(compareVersions(v(ordered[i]), v(ordered[i + 1])), -1, `${ordered[i]} < ${ordered[i + 1]}`);
      assert.equal(compareVersions(v(ordered[i + 1]), v(ordered[i])), 1, `${ordered[i + 1]} > ${ordered[i]}`);
    }
  });
  test('numeric, not string, comparison of parts', () => {
    assert.equal(compareVersions(v('1.10.0'), v('1.9.0')), 1);
  });
  test('equal versions, build metadata ignored', () => {
    assert.equal(compareVersions(v('1.3.0'), v('1.3.0+abc')), 0);
    assert.equal(compareVersions(v('1.3'), v('1.3.0')), 0);
  });
});

describe('compareBuilds', () => {
  test('versionCode wins over a contradicting versionName', () => {
    assert.deepEqual(
      compareBuilds({ versionCode: 15, versionName: '1.2.0' }, { versionCode: 14, versionName: '9.9.9' }),
      { order: 1, comparedBy: 'versionCode' },
    );
  });
  test('falls back to versionName when a code is missing on either side', () => {
    assert.deepEqual(compareBuilds({ versionCode: 14 }, { versionName: '1.0.0' }), null);
    assert.deepEqual(
      compareBuilds({ versionCode: 14, versionName: '1.3.0' }, { versionName: '1.3.1' }),
      { order: -1, comparedBy: 'versionName' },
    );
  });
  test('ignores invalid codes', () => {
    assert.deepEqual(
      compareBuilds({ versionCode: -1, versionName: '2.0.0' }, { versionCode: 3.5, versionName: '1.0.0' }),
      { order: 1, comparedBy: 'versionName' },
    );
  });
  test('null when nothing is comparable', () => {
    assert.equal(compareBuilds({}, {}), null);
    assert.equal(compareBuilds({ versionName: 'nightly' }, { versionName: '1.0.0' }), null);
  });
});

describe('checkForUpdate', () => {
  test('newer code: optional update', () => {
    const d = checkForUpdate({ versionCode: 13 }, { versionCode: 14 });
    assert.equal(d.status, 'optional');
    assert.equal(d.comparedBy, 'versionCode');
  });
  test('same or older: up to date', () => {
    assert.equal(checkForUpdate({ versionCode: 14 }, { versionCode: 14 }).status, 'up-to-date');
    assert.equal(checkForUpdate({ versionCode: 15 }, { versionCode: 14, mandatory: true }).status, 'up-to-date');
  });
  test('mandatory release: required', () => {
    assert.equal(checkForUpdate({ versionCode: 13 }, { versionCode: 14, mandatory: true }).status, 'required');
  });
  test('below minimum supported: required', () => {
    const d = checkForUpdate(
      { versionName: '1.1.0' },
      { versionName: '1.4.0', minimumSupported: { versionName: '1.2.0' } },
    );
    assert.equal(d.status, 'required');
    assert.match(d.reason, /minimum supported/);
  });
  test('at the minimum supported exactly: still optional', () => {
    const d = checkForUpdate(
      { versionCode: 12 },
      { versionCode: 14, minimumSupported: { versionCode: 12 } },
    );
    assert.equal(d.status, 'optional');
  });
  test('pre-release installed, final published: optional', () => {
    assert.equal(checkForUpdate({ versionName: '2.0.0-rc.1' }, { versionName: '2.0.0' }).status, 'optional');
  });
  test('cannot compare: unknown, never a guess', () => {
    const d = checkForUpdate({ versionName: 'dev-build' }, { versionCode: 14, versionName: '1.3.0' });
    assert.equal(d.status, 'unknown');
    assert.equal(d.comparedBy, 'none');
  });
});

describe('shouldPrompt (wall clock)', () => {
  const HOUR = 60 * 60 * 1000;
  const optional = checkForUpdate({ versionCode: 1 }, { versionCode: 2 });
  const required = checkForUpdate({ versionCode: 1 }, { versionCode: 2, mandatory: true });
  const upToDate = checkForUpdate({ versionCode: 2 }, { versionCode: 2 });
  const t0 = Date.UTC(2026, 10, 1, 9, 0, 0);

  test('never dismissed: prompt', () => {
    assert.equal(shouldPrompt(optional, null, t0), true);
  });
  test('inside the snooze: no prompt', () => {
    assert.equal(shouldPrompt(optional, t0, t0 + 23 * HOUR), false);
  });
  test('snooze ends exactly at dismissedAt + snooze', () => {
    assert.equal(shouldPrompt(optional, t0, t0 + 24 * HOUR - 1), false);
    assert.equal(shouldPrompt(optional, t0, t0 + 24 * HOUR), true);
  });
  test('deadline passed while suspended for days: prompt on the next call', () => {
    assert.equal(shouldPrompt(optional, t0, t0 + 5 * 24 * HOUR), true);
  });
  test('custom snooze length', () => {
    assert.equal(shouldPrompt(optional, t0, t0 + 2 * HOUR, 3 * HOUR), false);
    assert.equal(shouldPrompt(optional, t0, t0 + 3 * HOUR, 3 * HOUR), true);
  });
  test('clock moved backwards: stay quiet', () => {
    assert.equal(shouldPrompt(optional, t0, t0 - HOUR), false);
  });
  test('required update ignores the snooze', () => {
    assert.equal(shouldPrompt(required, t0, t0 + 1), true);
  });
  test('up to date or unknown: never prompt', () => {
    assert.equal(shouldPrompt(upToDate, null, t0), false);
    assert.equal(shouldPrompt(checkForUpdate({}, {}), null, t0), false);
  });
});

describe('isSha256Hex', () => {
  test('accepts 64 hex characters in any case', () => {
    assert.equal(isSha256Hex('a'.repeat(64)), true);
    assert.equal(isSha256Hex('0123456789ABCDEFabcdef'.padEnd(64, '0')), true);
  });
  test('rejects wrong length or non-hex', () => {
    assert.equal(isSha256Hex(''), false);
    assert.equal(isSha256Hex('a'.repeat(63)), false);
    assert.equal(isSha256Hex('a'.repeat(65)), false);
    assert.equal(isSha256Hex('g'.repeat(64)), false);
    assert.equal(isSha256Hex(' ' + 'a'.repeat(63)), false);
  });
});
