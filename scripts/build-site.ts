// Make the files of the web site that are not in git: the data in
// its small form, the calendar feeds, and the bundle of the browser
// code.

import { copyFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'rolldown'
import { getMonths, getSeasons, loadSolarEvents } from '../src/index.ts'
import { pack } from '../site/src/gcal.ts'

const out = new URL('../site/public/', import.meta.url)

writeFileSync(
  new URL('data.json', out),
  JSON.stringify(pack(getSeasons(), getMonths(), loadSolarEvents())),
)

for (const feed of ['months.ics', 'solar-events.ics']) {
  copyFileSync(
    new URL(`../ics/${feed}`, import.meta.url),
    new URL(feed, out),
  )
}

await build({
  input: fileURLToPath(new URL('../site/src/main.ts', import.meta.url)),
  output: {
    file: fileURLToPath(new URL('app.js', out)),
    format: 'esm',
    minify: true,
    sourcemap: true,
  },
})
