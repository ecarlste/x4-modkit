# Coding standards

Judgement calls a reviewer holds the code to. The linter, the typechecker and the tests enforce the mechanical rules.

## One home for MCP tool plumbing

MCP tool plumbing lives once, under `packages/mcp/src/tools/`: paging and cursors, the stack input with its native paths, error wrapping, open-enum marking, and the inputs every check tool shares. A tool reuses these. When a tool needs something they lack, extend the shared file so the next tool gets it too. [`docs/agents/codebase.md`](docs/agents/codebase.md#mcp-tools) names what each file holds.

## Swallowed errors

**A caught error names what it expects.** A `catch` that returns a fallback checks for the case the fallback stands for, such as a missing file, and rethrows the rest. If any error may take the fallback, a comment says why the result is still right.

## Glossary terms in identifiers

Identifiers, test titles and tool descriptions use the terms in [`GLOSSARY.md`](GLOSSARY.md), and read each term's _Avoid_ list as words to replace with the term: the layer stack is a `stack` even where it is ordered, and the game folder is an `install`.
