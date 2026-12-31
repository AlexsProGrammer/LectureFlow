// Starts the test database and Redis unless something already listens there (CI).
import { execFileSync } from 'node:child_process'
import net from 'node:net'

const isOpen = (port) =>
  new Promise((resolve) => {
    const socket = net.connect({ port, host: '127.0.0.1' })
    socket.once('connect', () => { socket.destroy(); resolve(true) })
    socket.once('error', () => resolve(false))
  })

const open = await Promise.all([isOpen(55432), isOpen(56379)])
if (!open.every(Boolean)) {
  execFileSync('docker', ['compose', '-f', 'docker-compose.test.yml', 'up', '-d', '--wait'], { stdio: 'inherit' })
}
