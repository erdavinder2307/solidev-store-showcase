/**
 * Release check: is there an update, and must the user take it?
 *
 * A small, dependency-free helper for an app store client or a self-updating app.
 *
 * - Build numbers win. When both sides carry a numeric build code (Android's versionCode, an
 *   iOS build number), that is what decides "newer". Display names such as "1.3.0" are copy.
 * - Otherwise version names are compared with Semantic Versioning 2.0.0 precedence, including
 *   pre-release identifiers ("1.4.0-beta.2" < "1.4.0"). Build metadata ("+abc") is ignored.
 * - When nothing comparable is known, the answer is "unknown", never a guess.
 * - "Remind me later" is worked out from wall-clock timestamps passed in, so it survives the app
 *   being suspended or killed. A required update is never snoozed.
 *
 * Written fresh for a showcase. It is not product code.
 */

export interface Version {
  major: number;
  minor: number;
  patch: number;
  /** Pre-release identifiers, e.g. ["beta", 2]. Empty for a normal release. */
  prerelease: Array<string | number>;
}

export interface Build {
  /** Monotonic integer build code. Authoritative when both sides have one. */
  versionCode?: number;
  /** Human version name, e.g. "1.3.0" or "v2.0.0-rc.1". */
  versionName?: string;
}

export interface Release extends Build {
  /** The publisher marked this release as one every user must install. */
  mandatory?: boolean;
  /** Installed builds below this are no longer supported and must update. */
  minimumSupported?: Build;
}

export type UpdateStatus = 'up-to-date' | 'optional' | 'required' | 'unknown';

export interface UpdateDecision {
  status: UpdateStatus;
  /** Which rule decided: 'versionCode', 'versionName' or 'none'. */
  comparedBy: 'versionCode' | 'versionName' | 'none';
  reason: string;
}

const SEMVER =
  /^v?(0|[1-9]\d*)(?:\.(0|[1-9]\d*))?(?:\.(0|[1-9]\d*))?(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+[0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*)?$/;

/**
 * Parses "1.2.3", "v1.2.3-beta.1+build.7", and the short forms "1" and "1.2" (missing parts are 0).
 * Returns null for anything else, including leading zeros ("01.2.3") and empty identifiers.
 */
export function parseVersion(text: string): Version | null {
  const match = SEMVER.exec(text.trim());
  if (!match) return null;
  const [, major, minor, patch, pre] = match;
  const prerelease: Array<string | number> = [];
  if (pre !== undefined) {
    for (const id of pre.split('.')) {
      if (/^\d+$/.test(id)) {
        if (id.length > 1 && id.startsWith('0')) return null; // SemVer 9: no leading zeros
        prerelease.push(Number(id));
      } else {
        prerelease.push(id);
      }
    }
  }
  const nums = [major, minor ?? '0', patch ?? '0'].map(Number);
  if (nums.some((n) => !Number.isSafeInteger(n))) return null;
  return { major: nums[0], minor: nums[1], patch: nums[2], prerelease };
}

function sign(n: number): -1 | 0 | 1 {
  return n < 0 ? -1 : n > 0 ? 1 : 0;
}

/** SemVer precedence: -1 if a < b, 0 if equal, 1 if a > b. */
export function compareVersions(a: Version, b: Version): -1 | 0 | 1 {
  const core = sign(a.major - b.major) || sign(a.minor - b.minor) || sign(a.patch - b.patch);
  if (core !== 0) return core;
  // A release ranks above any of its pre-releases.
  if (a.prerelease.length === 0 || b.prerelease.length === 0) {
    return sign(b.prerelease.length - a.prerelease.length);
  }
  const len = Math.min(a.prerelease.length, b.prerelease.length);
  for (let i = 0; i < len; i++) {
    const x = a.prerelease[i];
    const y = b.prerelease[i];
    if (x === y) continue;
    if (typeof x === 'number' && typeof y === 'number') return sign(x - y);
    if (typeof x === 'number') return -1; // numeric identifiers rank below alphanumeric
    if (typeof y === 'number') return 1;
    return x < y ? -1 : 1; // ASCII order
  }
  return sign(a.prerelease.length - b.prerelease.length);
}

function isBuildCode(n: unknown): n is number {
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= 0;
}

/**
 * Compares two builds: by versionCode when both have a valid one, otherwise by versionName.
 * Returns null when they cannot be compared.
 */
export function compareBuilds(
  a: Build,
  b: Build,
): { order: -1 | 0 | 1; comparedBy: 'versionCode' | 'versionName' } | null {
  if (isBuildCode(a.versionCode) && isBuildCode(b.versionCode)) {
    return { order: sign(a.versionCode - b.versionCode), comparedBy: 'versionCode' };
  }
  const va = a.versionName !== undefined ? parseVersion(a.versionName) : null;
  const vb = b.versionName !== undefined ? parseVersion(b.versionName) : null;
  if (va && vb) return { order: compareVersions(va, vb), comparedBy: 'versionName' };
  return null;
}

/** Decides whether `latest` is an update for `installed`, and whether it is required. */
export function checkForUpdate(installed: Build, latest: Release): UpdateDecision {
  const cmp = compareBuilds(installed, latest);
  if (cmp === null) {
    return { status: 'unknown', comparedBy: 'none', reason: 'no comparable version on both sides' };
  }
  if (cmp.order >= 0) {
    return { status: 'up-to-date', comparedBy: cmp.comparedBy, reason: 'installed build is current or newer' };
  }
  if (latest.mandatory) {
    return { status: 'required', comparedBy: cmp.comparedBy, reason: 'release is marked mandatory' };
  }
  if (latest.minimumSupported) {
    const floor = compareBuilds(installed, latest.minimumSupported);
    if (floor !== null && floor.order < 0) {
      return { status: 'required', comparedBy: cmp.comparedBy, reason: 'installed build is below the minimum supported' };
    }
  }
  return { status: 'optional', comparedBy: cmp.comparedBy, reason: 'a newer build is available' };
}

/**
 * Whether to show the update prompt now.
 *
 * `dismissedAt` and `now` are wall-clock times in milliseconds (e.g. Date.now()). The snooze ends at
 * dismissedAt + snoozeMs, worked out on every call, so a prompt that fell due while the app was
 * suspended shows on the next call instead of being lost. A clock that moved backwards (now before
 * dismissedAt) counts as "still snoozed" rather than as a reason to nag.
 */
export function shouldPrompt(
  decision: UpdateDecision,
  dismissedAt: number | null,
  now: number,
  snoozeMs: number = 24 * 60 * 60 * 1000,
): boolean {
  if (decision.status === 'required') return true;
  if (decision.status !== 'optional') return false;
  if (dismissedAt === null) return true;
  if (now < dismissedAt) return false;
  return now >= dismissedAt + snoozeMs;
}

/** True for a 64-character hex SHA-256 digest (any case), the format stores publish for downloads. */
export function isSha256Hex(value: string): boolean {
  return /^[0-9a-fA-F]{64}$/.test(value);
}
