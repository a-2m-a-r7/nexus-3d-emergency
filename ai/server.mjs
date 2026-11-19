import { createServer } from 'node:http'
import { explain } from './explain.mjs'
import { aiConfig } from './config.mjs'

const server = createServer(async (req, res) => {
  const send = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(body)) }
  if (req.method === 'GET' && req.url === '/health') return send(200, { ok: true, configured: Boolean(aiConfig().key) })
  if (req.method !== 'POST' || req.url !== '/explain') return send(404, { error: { code: 'not_found', message: 'Unknown operation' } })
  try {
    let body = ''
    for await (const chunk of req) { body += chunk; if (body.length > 2_000_000) return send(413, { error: { code: 'too_large', message: 'Snapshot is too large' } }) }
    const data = JSON.parse(body)
    if (typeof data.question !== 'string' || !data.question.trim() || data.question.length > 2000 || !Number.isInteger(data.state?.runId) || !data.state?.analytics) return send(400, { error: { code: 'invalid_request', message: 'Question and authoritative snapshot required' } })
    for (const flag of ['allowOffline', 'offlineOnly']) if (data[flag] !== undefined && typeof data[flag] !== 'boolean') return send(400, {error: {code: 'invalid_request', message: 'Invalid analysis mode'}})
    const result = await explain(data.question, data.state, data.history, {...aiConfig(), structured: true, allowOffline: data.allowOffline, offlineOnly: data.offlineOnly, language: data.language === 'ar' ? 'ar' : 'en'})
    send(result.status, result.body)
  } catch { send(400, { error: { code: 'invalid_request', message: 'Invalid request body' } }) }
})
server.requestTimeout = 30000
server.listen(8081, '127.0.0.1', () => console.log('NEXUS optional AI service: http://127.0.0.1:8081 (credentials remain server-side)'))
process.on('SIGINT', () => server.close())
process.on('SIGTERM', () => server.close())
