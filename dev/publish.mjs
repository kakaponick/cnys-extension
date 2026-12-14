// Packs the extension and sends it to the Chrome Web Store through the API v2 and a service account.
// Usage:
//   npm run publish -- --status   the store's state: the live version and the one under review
//   npm run zip                   only build .dev/cnys-<version>.zip (same as npm run publish -- --pack)
//   npm run publish               build, upload and submit for review (published once Google approves)
//   npm run publish -- --submit   submit the draft already uploaded (after fixing what the dashboard asked for)
//   npm run publish -- --cancel   take back the version under review before it is published
// Settings: .dev/publish.json (outside git) — { "keyFile": "<path to the service account's JSON key>",
// "publisherId": "<Developer Dashboard → Account → Publisher ID>" }; CWS_KEY_FILE and CWS_PUBLISHER_ID override them.
// The key and the token never reach the output.
import { createSign } from 'node:crypto'
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'
import { crc32, deflateRawSync } from 'node:zlib'
import { execFileSync } from 'node:child_process'

const ITEM = 'aoccggejlccnodmfimkkfmpdkpgfonbb'
const ENTRIES = ['manifest.json', 'hdrezka', 'images']
const API = 'https://chromewebstore.googleapis.com'
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const args = new Set(process.argv.slice(2))
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'))

function settings () {
  const file = join(root, '.dev', 'publish.json')
  const saved = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}
  const keyFile = (process.env.CWS_KEY_FILE || saved.keyFile || '').replace(/^~(?=[\\/])/, homedir())
  const publisherId = process.env.CWS_PUBLISHER_ID || saved.publisherId || ''
  if (!keyFile) fail('no key file: set "keyFile" in .dev/publish.json or CWS_KEY_FILE')
  if (!existsSync(keyFile)) fail('the key file is not there: ' + keyFile)
  if (!publisherId) fail('no publisher ID: set "publisherId" in .dev/publish.json or CWS_PUBLISHER_ID (Developer Dashboard → Account)')
  return { keyFile, publisherId }
}

function fail (message) {
  console.error('publish: ' + message)
  process.exit(1)
}

// ---------- Package ----------

function files () {
  const out = []
  const walk = path => {
    if (statSync(path).isDirectory()) {
      for (const name of readdirSync(path).sort()) walk(join(path, name))
    } else if (!/\.md$/i.test(path)) {
      out.push(path)
    }
  }
  for (const entry of ENTRIES) walk(join(root, entry))
  return out
}

// A plain ZIP: deflated entries, a central directory, no extras.
function zip (paths) {
  const local = []
  const central = []
  let offset = 0
  const stamp = dosTime(new Date())
  for (const path of paths) {
    const name = Buffer.from(relative(root, path).split('\\').join('/'))
    const data = readFileSync(path)
    const packed = deflateRawSync(data, { level: 9 })
    const crc = crc32(data)
    const head = Buffer.alloc(30)
    head.writeUInt32LE(0x04034b50, 0)
    head.writeUInt16LE(20, 4)
    head.writeUInt16LE(0x0800, 6)
    head.writeUInt16LE(8, 8)
    head.writeUInt32LE(stamp, 10)
    head.writeUInt32LE(crc, 14)
    head.writeUInt32LE(packed.length, 18)
    head.writeUInt32LE(data.length, 22)
    head.writeUInt16LE(name.length, 26)
    local.push(head, name, packed)
    const entry = Buffer.alloc(46)
    entry.writeUInt32LE(0x02014b50, 0)
    entry.writeUInt16LE(20, 4)
    entry.writeUInt16LE(20, 6)
    entry.writeUInt16LE(0x0800, 8)
    entry.writeUInt16LE(8, 10)
    entry.writeUInt32LE(stamp, 12)
    entry.writeUInt32LE(crc, 16)
    entry.writeUInt32LE(packed.length, 20)
    entry.writeUInt32LE(data.length, 24)
    entry.writeUInt16LE(name.length, 28)
    entry.writeUInt32LE(offset, 42)
    central.push(entry, name)
    offset += head.length + name.length + packed.length
  }
  const directory = Buffer.concat(central)
  const end = Buffer.alloc(22)
  end.writeUInt32LE(0x06054b50, 0)
  end.writeUInt16LE(paths.length, 8)
  end.writeUInt16LE(paths.length, 10)
  end.writeUInt32LE(directory.length, 12)
  end.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, directory, end])
}

function dosTime (date) {
  const time = (date.getHours() << 11) | (date.getMinutes() << 5) | (date.getSeconds() >> 1)
  const day = ((date.getFullYear() - 1980) << 9) | ((date.getMonth() + 1) << 5) | date.getDate()
  return ((day << 16) | time) >>> 0
}

function pack () {
  const paths = files()
  const out = join(root, '.dev', `cnys-${manifest.version}.zip`)
  const data = zip(paths)
  writeFileSync(out, data)
  console.log(`packed ${paths.length} files, ${(data.length / 1024).toFixed(0)} KB → ${relative(root, out)}`)
  return data
}

// ---------- Store ----------

async function token (keyFile) {
  const key = JSON.parse(readFileSync(keyFile, 'utf8'))
  const now = Math.floor(Date.now() / 1000)
  const audience = key.token_uri || 'https://oauth2.googleapis.com/token'
  const part = value => Buffer.from(JSON.stringify(value)).toString('base64url')
  const body = part({ alg: 'RS256', typ: 'JWT', kid: key.private_key_id }) + '.' +
    part({ iss: key.client_email, scope: SCOPE, aud: audience, iat: now, exp: now + 3600 })
  const signature = createSign('RSA-SHA256').update(body).sign(key.private_key).toString('base64url')
  const response = await fetch(audience, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: body + '.' + signature })
  })
  const answer = await response.json().catch(() => ({}))
  if (!response.ok || !answer.access_token) fail(`token refused (${response.status}): ${answer.error || ''} ${answer.error_description || ''}`.trim())
  return answer.access_token
}

async function call (auth, method, path, body, headers = {}) {
  const response = await fetch(API + path, { method, body, headers: { Authorization: 'Bearer ' + auth, ...headers } })
  const text = await response.text()
  let answer
  try { answer = JSON.parse(text) } catch { answer = { raw: text.slice(0, 400) } }
  if (!response.ok) {
    const details = (answer.error?.details || []).map(detail => '\n  ' + JSON.stringify(detail)).join('')
    fail(`${method} ${path.replace(/\?.*/, '')} → ${response.status}: ${answer.error?.message || answer.raw || ''}${details}`)
  }
  return answer
}

function describe (status) {
  const version = revision => revision?.distributionChannels?.map(channel => channel.crxVersion).join(', ') || '—'
  const live = status.publishedItemRevisionStatus
  const sent = status.submittedItemRevisionStatus
  console.log(`live:      ${version(live)}${live ? ' (' + live.state + ')' : ''}`)
  console.log(`submitted: ${sent ? version(sent) + ' (' + sent.state + ')' : '—'}`)
  if (status.lastAsyncUploadState) console.log(`last upload: ${status.lastAsyncUploadState}`)
  if (status.takenDown) console.log('the item is taken down')
  if (status.warned) console.log('the item has a warning in the dashboard')
}

function newer (a, b) {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0)
  }
  return false
}

// ---------- Run ----------

if (args.has('--pack')) {
  pack()
  process.exit(0)
}

const { keyFile, publisherId } = settings()
const item = `/v2/publishers/${publisherId}/items/${ITEM}`
const auth = await token(keyFile)
const status = await call(auth, 'GET', item + ':fetchStatus')

if (args.has('--status')) {
  console.log(`local:     ${manifest.version}`)
  describe(status)
  process.exit(0)
}

// A version sent for review by mistake: taken back before Google publishes it. The upload stays as a draft.
if (args.has('--cancel')) {
  if (!status.submittedItemRevisionStatus) fail('nothing is under review')
  await call(auth, 'POST', item + ':cancelSubmission')
  describe(await call(auth, 'GET', item + ':fetchStatus'))
  process.exit(0)
}

const live = status.publishedItemRevisionStatus?.distributionChannels?.[0]?.crxVersion
if (live && !newer(manifest.version, live)) fail(`manifest version ${manifest.version} is not above the live ${live}`)
const dirty = execFileSync('git', ['status', '--porcelain', '--', ...ENTRIES], { cwd: root, encoding: 'utf8' }).trim()
if (dirty && !args.has('--dirty')) fail('uncommitted changes in the extension files — commit them first (or pass --dirty):\n' + dirty)

if (args.has('--submit')) {
  const published = await call(auth, 'POST', item + ':publish', JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }), { 'Content-Type': 'application/json' })
  console.log(`submitted: ${published.state}`)
  process.exit(0)
}

const data = pack()
let upload = await call(auth, 'POST', `/upload${item}:upload`, data, { 'Content-Type': 'application/zip' })
for (let i = 0; upload.uploadState === 'IN_PROGRESS' && i < 30; i++) {
  await new Promise(resolve => setTimeout(resolve, 2000))
  const now = await call(auth, 'GET', item + ':fetchStatus')
  upload = { ...upload, uploadState: now.lastAsyncUploadState || upload.uploadState }
}
if (upload.uploadState !== 'SUCCEEDED') fail('upload ended as ' + upload.uploadState)
console.log(`uploaded ${upload.crxVersion || manifest.version}`)

const published = await call(auth, 'POST', item + ':publish', JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }), { 'Content-Type': 'application/json' })
console.log(`submitted: ${published.state}`)
for (const warning of published.warningInfo?.warnings || []) console.log(`warning: ${warning.reason} — ${warning.description}`)
