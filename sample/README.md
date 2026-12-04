# "Update available?" checker (sample module)

A small, dependency-free TypeScript module for the question every app store client and self-updating app asks:
is there a newer build, and must the user install it?

- **Build codes win.** When both sides carry a numeric build code (Android's `versionCode`, an iOS build number),
  that alone decides which is newer. A name such as `"1.3.0"` is display text and can disagree with the code.
- **Otherwise, Semantic Versioning 2.0.0.** `parseVersion` accepts `1.2.3`, `v1.2.3-beta.2+build.7` and the short
  forms `1` and `1.2`, and rejects leading zeros and empty identifiers. `compareVersions` follows SemVer precedence:
  `1.0.0-alpha < 1.0.0-alpha.1 < 1.0.0-beta.11 < 1.0.0-rc.1 < 1.0.0 < 1.10.0`. Build metadata is ignored.
- **Optional or required.** `checkForUpdate` says `optional`, `required` (the release is marked mandatory, or the
  installed build is below the minimum supported one), `up-to-date`, or `unknown` when nothing comparable is known.
  It never guesses.
- **"Remind me later" on the wall clock.** `shouldPrompt` takes the time the prompt was dismissed and the current
  time and works out the end of the snooze on every call, so a reminder that fell due while the app was suspended
  shows on the next call. A required update is never snoozed; a clock that went backwards keeps the prompt quiet.
- **Checksum format.** `isSha256Hex` checks that a published download checksum is a 64-character hex SHA-256.

Written fresh for this showcase. It is not code from Solidev Store.

## Use

```ts
import { checkForUpdate, shouldPrompt } from './src/release-check.ts';

const decision = checkForUpdate(
  { versionCode: 13, versionName: '1.2.0' },                    // installed
  { versionCode: 14, versionName: '1.3.0', mandatory: false },  // latest published
);
// { status: 'optional', comparedBy: 'versionCode', reason: 'a newer build is available' }

const dismissedAt = null; // or the Date.now() saved when the user tapped "Later"
if (shouldPrompt(decision, dismissedAt, Date.now())) {
  // show the update dialog
}
```

## Test

Node.js 23.6 or newer runs the TypeScript files directly, with no build step and nothing to install:

```bash
node --test test/
```

Optional type check:

```bash
npm install
npm run typecheck
```

## Files

| File | What it is |
|---|---|
| `src/release-check.ts` | `parseVersion`, `compareVersions`, `compareBuilds`, `checkForUpdate`, `shouldPrompt`, `isSha256Hex` |
| `test/release-check.test.ts` | 41 tests (Node test runner): parsing and rejecting versions, the SemVer precedence example order, build code vs name, mandatory and minimum-supported releases, snooze edges, checksum format |
| `package.json` | Test and type-check scripts; TypeScript and Node types are development-only |
| `tsconfig.json` | Strict compiler settings for the type check |

## Not covered

Downloading, verifying or installing anything; staged roll-outs (offering a release to a share of users first);
per-device compatibility such as minimum OS version or CPU architecture; and where the dismissal time is stored.
Keep that timestamp somewhere that survives the app being killed.
