const fs = require('node:fs')
const path = require('node:path')
const assert = require('node:assert/strict')
const crypto = require('node:crypto')

/** Check the original ZIPs, upload note and official outline document against their committed digests. */
function archiveRows() {
  const dir = path.join(__dirname, 'handoff-8dec/source')
  const lines = fs.readFileSync(path.join(dir, 'MANIFEST.csv'), 'utf8').trimEnd().split('\n').slice(1)
  const rows = lines.map(line => { const [file, bytes, sha256] = line.split(','); return { file, bytes: Number(bytes), sha256 } })
  for (const row of rows) {
    const bytes = fs.readFileSync(path.join(dir, row.file))
    assert.equal(bytes.length, row.bytes, row.file)
    assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'), row.sha256, row.file)
  }
  return rows
}
module.exports = { archiveRows }
