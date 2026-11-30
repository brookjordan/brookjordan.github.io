# Jeveration colour atlas

The release builder reads the compact run's original gallery data and verified compression ledger. It emits the static contact sheet and one JSON detail batch per 50 images. The image anchors, colour sequence, hero and favourite marks are emitted from the same ordered rows.

From the site root, run:

```sh
node scripts/jeveration/build.mjs /path/to/run/gallery-data.js /path/to/run/release/compression.json projects/localimagegen/jeveration
```

Serve the generated directory over HTTP to use the on-demand detail files. The contact sheet itself has stable fragment links and direct image links. The visible tile, map cursor and viewport palette share one gallery state. The viewer keeps its own frame and palette so opening or paging through it preserves the location of the contact sheet.
