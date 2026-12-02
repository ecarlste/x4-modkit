# x4-modkit

Shared tooling for building and checking X4: Foundations mods that sit on top of the base game, its DLC, and total conversions such as SWI.

## Language

**Install**:
The game folder on disk: the base game's catalogs, plus every DLC and mod under its `extensions/` folder. It is the source core reads every layer from.
_Avoid_: Game dir, install dir

**Layer**:
One source of game files in load order: vanilla X4, a DLC, a total conversion (e.g. SWI), or a mod under development.
_Avoid_: Base (when meaning a single source), extension (when meaning a source in general)

**Layer stack**:
An ordered list of layers, lowest first, whose merged result is what the game actually loads.
_Avoid_: Load order (when meaning the stack itself), bases
