# Download badge artwork

The download badges use two brand marks from the SVG Logos collection on [Icônes](https://icones.js.org/collection/logos).

- [`partners/npm.svg`](partners/npm.svg) uses [`logos:npm-icon`](https://icones.js.org/collection/logos?icon=logos:npm-icon).
- [`partners/jsdelivr.svg`](partners/jsdelivr.svg) uses [`logos:jsdelivr`](https://icones.js.org/collection/logos?icon=logos:jsdelivr).

The local SVGs retain the paths, colors and view boxes from Icônes. The generator sets their size and position.

Run `node scripts/update-downloads.mjs --render` to regenerate the SVG badges in `docs/` from the saved statistics without contacting any registry. The monthly workflow refreshes the statistics before rendering. Monthly npm downloads are shown separately and are already included in the lifetime total.
