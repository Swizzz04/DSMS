// npm run dev:all — starts the admin portal (port 5173) and the public website (port 5175)
// together in one terminal. Open the admin at http://localhost:5173 and the website at
// http://localhost:5173/site/ . Press Ctrl+C once to stop both.
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'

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
  run('admin', ['run', 'dev']),
  run('site ', ['--prefix', 'website', 'run', 'dev']),
]
const stopAll = () => { children.forEach(c => { try { c.kill() } catch { /* already stopped */ } }); process.exit(0) }
process.on('SIGINT', stopAll)
process.on('SIGTERM', stopAll)
children.forEach(c => c.on('exit', code => { if (code) { console.error(`\nOne server stopped (exit ${code}); stopping the other.`); stopAll() } }))
