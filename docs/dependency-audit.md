# Dependency audit

CI runs `bun audit --prod --audit-level=high` (`.github/workflows/dependency-audit.yml`) on every pull
request, on pushes to `main` and `dev`, and weekly. It fails on any high or critical advisory in the
production dependency tree. It reads `bun.lock`, so no install is needed.

## Fixing a finding

1. `bun audit fix` bumps vulnerable packages to the lowest safe version that still satisfies every
   dependent's range. Use `bun audit fix --dry-run` first.
2. When a dependent pins the vulnerable version exactly (`@coinbase/cdp-sdk` pins axios), add an
   `overrides` entry in `package.json` pinned to the lowest patched version in the same major, and skip a
   version the registry marks as deprecated.
3. A package we declare ourselves is pinned in `package.json` (`check:pinned-deps` wants exact versions).

Do not use `bun audit fix --latest` or an override that crosses a major without checking the dependent
still works. In a 0.x package a minor is a breaking change, so `^0.2.2` does not allow 0.3.
`decode-uri-component` 0.3 and later are ESM-only and `query-string` 7 loads it with `require`, so its
override to 0.5.1 comes with `patches/query-string@7.1.3.patch`, which reads the default export.
`plist` 5 is ESM-only too, but `simple-plist` 1.3.1 calls only `parse` and `build`, and Node 22 loads it
through `require`, so its override to 5.0.1 needs no patch. Only `expo prebuild` uses it.

`bun audit fix` ignores the 7-day `minimumReleaseAge` for a patched release. Read the release's published
diff before you keep a version it picked that is younger than that. To move one package past the age
check without `bun audit fix`, run `bun update NAME --minimum-release-age-excludes=NAME`.

## Exceptions

An advisory can be ignored only if it cannot be fixed without a breaking bump and either is not
reachable from our code or the reachable exposure is stated here and accepted on purpose. It can also be
ignored while every patched release is younger than the 7-day `minimumReleaseAge` in `bunfig.toml`,
until the oldest one passes it. Its GHSA id goes in `.bun-audit-ignore`, one per line. The ignore is by
advisory id, so it hides that advisory on every path.

- `domutils` (GHSA-42h4-gpjh-8xhf and GHSA-67qx-9g9r-35qr). The fix is in 4.1, a major that `css-select` 5
  does not accept, and `react-native-svg` needs `css-select` 5. Only the `react-native-svg/css` entry loads it, and
  the app does not import that entry. Remove both when `react-native-svg` moves to `css-select` 7.
