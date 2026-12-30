import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import { pathToFileURL } from 'node:url'
const derive = promisify(scrypt)
export async function hashPassword(password, salt = randomBytes(16).toString('hex')) {
  const key = await derive(password, salt, 64, { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 })
  return salt + ':' + key.toString('hex')
}
export async function verify(password, expected) {
  const actual = await hashPassword(password, expected.split(':')[0])
  return (
    actual.length === expected.length && timingSafeEqual(Buffer.from(actual), Buffer.from(expected))
  )
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  if (!process.stdin.isTTY) throw Error('Run npm run admin:hash in an interactive terminal')
  process.stdout.write('Enter a unique admin password, 14-128 characters (hidden): ')
  process.stdin.setRawMode(true)
  process.stdin.setEncoding('utf8')
  let val = ''
  process.stdin.on('data', async (chunk) => {
    for (const k of chunk) {
      if (k === '\u0003') process.exit(1)
      if (k === '\r' || k === '\n') {
        process.stdin.setRawMode(false)
        process.stdin.pause()
        if (val.length < 14 || val.length > 128) {
          console.error('\nUse 14-128 characters.')
          process.exit(1)
        }
        console.log('\nADMIN_PASSWORD_HASH=' + (await hashPassword(val)))
        return
      }
      if (k === '\u007f' || k === '\b') val = val.slice(0, -1)
      else if (k >= ' ') val += k
    }
  })
}
