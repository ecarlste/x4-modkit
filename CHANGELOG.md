# Changelog

All notable changes to `x4-modkit` and `x4-mod-mcp` are documented here. Both packages share one version.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow strict
[Semantic Versioning](https://semver.org/spec/v2.0.0.html) (see `docs/adr/0002-versioning-and-contract.md`).

## Unreleased

### Added

- npm workspace with the `x4-modkit` (core) and `x4-mod-mcp` packages, an MCP-only Claude Code plugin under
  `plugin/`, and the repo root as its plugin marketplace.
- `resolveConfig(cwd)` resolves `X4_PATH`, `X4_MOD_PATH` and `X4_LOG`, each with its source: arguments beat
  the environment, which beats the repo's `x4.env` (found walking up to the repo root). `x4.env.example`
  documents the keys.
- `requireConfigKey` throws `ModkitError` with code `config-missing-key` and details `{ key, searched }`.
- `x4-mod-mcp` stdio server that starts even with keys missing, with a read-only `config` tool that returns
  each resolved key, its source, the missing keys, the files searched and the server version.
- Core reads an install through its catalogs and loose files. `resolveStack(installPath, top, opts)` returns
  vanilla as one layer with its sources in order (loose, then `NN.cat` ascending; loose on top with
  `preferLooseFiles`) and the game version from `version.dat`. `summarizeStack` gives the summary every result
  repeats. `readSourceFile` and `listSourceFiles` read and list one source; game paths are lowercase with
  forward slashes and lookups ignore case on every platform.
- Catalog lines `path size time md5` are read with cumulative offsets, and every file read is checked against
  its MD5. `_sig.cat` catalogs are ignored. New error codes: `install-missing-catalog`, `install-md5-mismatch`
  and `install-unsupported-catalog` (for `subst_v###`/`ext_v###`).
- `x4-modkit/testing` builds fake installs with real `.cat/.dat` pairs, `content.xml` and `version.dat`:
  `fakeInstall()`, `layer()`, `diff()`, `contentXml()`, plus `buildCatalog`, `writeCatalog`, `writeLayer` and
  `writeInstall`.
- `x4-mod-mcp` `stack` tool: layers, versions, sources, order, whether the order is verified, and the game
  version. Core errors come back as tool errors with `{ error: { code, message, details } }`.
