type Reply = { id: number; status: number; body: unknown }
let socket: WebSocket | null = null
let opening: Promise<WebSocket> | null = null
let sequence = 0
const pending = new Map<
  number,
  {
    resolve: (reply: Reply) => void
    reject: (error: Error) => void
    timer: ReturnType<typeof setTimeout>
    connection: WebSocket
  }
>()

function connect(): Promise<WebSocket> {
  if (socket?.readyState === WebSocket.OPEN) return Promise.resolve(socket)
  if (opening) return opening
  opening = new Promise((resolve, reject) => {
    const next = new WebSocket(
      `${location.protocol === 'https:' ? 'wss:' : 'ws:'}//${location.host}/cloud/transport`,
    )
    socket = next
    const timer = setTimeout(() => next.close(), 20000)
    next.onopen = () => {
      clearTimeout(timer)
      opening = null
      resolve(next)
    }
    next.onmessage = (event) => {
      try {
        const reply: Reply = JSON.parse(event.data)
        const request = pending.get(reply.id)
        if (request) {
          clearTimeout(request.timer)
          pending.delete(reply.id)
          request.resolve(reply)
        }
      } catch {
        next.close()
      }
    }
    next.onerror = () => next.close()
    next.onclose = () => {
      clearTimeout(timer)
      if (socket === next) {
        socket = null
        opening = null
      }
      const error = new Error('Cloud connection closed; reconnecting on next refresh')
      reject(error)
      for (const [id, request] of pending) {
        if (request.connection !== next) continue
        clearTimeout(request.timer)
        request.reject(error)
        pending.delete(id)
      }
    }
  })
  return opening
}

export async function cloudRequest(path: string, method: string, body: unknown, timeout: number) {
  const connection = await connect()
  const reply = await new Promise<Reply>((resolve, reject) => {
    const id = ++sequence
    const timer = setTimeout(() => {
      pending.delete(id)
      reject(new Error('Cloud request timed out'))
    }, timeout)
    pending.set(id, { resolve, reject, timer, connection })
    try {
      connection.send(JSON.stringify({ id, path, method, body }))
    } catch (error) {
      clearTimeout(timer)
      pending.delete(id)
      reject(error)
    }
  })
  return { ok: reply.status >= 200 && reply.status < 300, json: async () => reply.body }
}
