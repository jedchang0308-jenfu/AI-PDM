// This entrypoint has only its launcher's private Node IPC channel. Next keeps
// ownership of its worker and waits for that worker during its normal cleanup.
let stopping = false
function shutdown() {
  if (stopping) return
  stopping = true
  const deadline = Date.now() + 10000
  function deliver() {
    if (process.listenerCount('SIGTERM')) process.emit('SIGTERM')
    else if (Date.now() < deadline) setTimeout(deliver, 25)
    else { console.error('LOCAL_HOST_NEXT_SHUTDOWN_HANDLER_UNAVAILABLE'); process.exit(1) }
  }
  deliver()
}
if (process.send) {
  process.on('message', message => { if (message === 'shutdown') shutdown() })
  process.once('disconnect', shutdown)
}
await import('../node_modules/next/dist/bin/next')
