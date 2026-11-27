import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const dist = new URL('../dist/', import.meta.url)
const files = (await readdir(dist, { recursive: true, withFileTypes: true }))
  .filter((entry) => entry.isFile() && !entry.name.startsWith('.') && !['_headers', 'sw.js'].includes(entry.name))
  .map((entry) => relative(fileURLToPath(dist), join(entry.parentPath ?? entry.path, entry.name)).split(sep).join('/'))
  .sort()

const hash = createHash('sha256')
for (const file of files) {
  hash.update(file)
  hash.update(await readFile(new URL(file, dist)))
}
const template = await readFile(new URL('./service-worker.js', import.meta.url), 'utf8')
hash.update(template)
await writeFile(new URL('sw.js', dist), template
  .replace("'__BUILD_ID__'", JSON.stringify(hash.digest('hex').slice(0, 16)))
  .replace("'__PRECACHE__'", JSON.stringify(files)))
