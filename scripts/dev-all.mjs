// npm run dev:all — starts the admin portal (port 5173), the public website (port 5175) and the
// student portal (port 5174) together in one terminal. Open everything through the admin's address,
// so all three share one browser storage:
//   Admin           http://localhost:5173
//   Website         http://localhost:5173/site/
//   Student portal  http://localhost:5173/portal/
// Press Ctrl+C once to stop them all.
//
// The student portal lives in its own folder next to DSMS (…\Downloads\DSSP\portal). If that folder
// or its packages are missing, the admin and website still start and a note says what to do.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { resolve } from 'node:path'

const PORTAL_DIR = resolve('..', 'DSSP', 'portal')

if (!existsSync('website/node_modules')) {
  console.error('\nThe website has not been installed yet. Run this once, then try again:\n  npm --prefix website install\n')
  process.exit(1)
}

const run = (name, args) => {
  const child = spawn('npm', args, { stdio: ['inherit', 'pipe', 'pipe'], shell: true })
  const tag = (line) => (line ? `[${name}] ${line}` : line)
  const pipe = (from, to) => from.on('data', d => to.write(d.toString().split('\n').map(tag).join('\n')))
  pipe(child.stdout, process.stdout)
  pipe(child.stderr, process.stderr)
  return child
}

const children = [
  run('admin ', ['run', 'dev']),
  run('site  ', ['--prefix', 'website', 'run', 'dev']),
]

if (!existsSync(PORTAL_DIR)) {
  console.warn(`\nStudent portal not started: no folder at ${PORTAL_DIR}\n(It should sit next to DSMS, as DSSP\\portal.)\n`)
} else if (!existsSync(resolve(PORTAL_DIR, 'node_modules'))) {
  console.warn(`\nStudent portal not started: it has not been installed yet. Run this once, then try again:\n  npm --prefix "${PORTAL_DIR}" install\n`)
} else {
  children.push(run('portal', ['--prefix', `"${PORTAL_DIR}"`, 'run', 'dev']))
}

const stopAll = () => { children.forEach(c => { try { c.kill() } catch { /* already stopped */ } }); process.exit(0) }
process.on('SIGINT', stopAll)
process.on('SIGTERM', stopAll)
children.forEach(c => c.on('exit', code => { if (code) { console.error(`\nOne server stopped (exit ${code}); stopping the others.`); stopAll() } }))
