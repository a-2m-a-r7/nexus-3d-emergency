// Facts are rendered locally from authoritative evidence, never from model-supplied values.
export function evidenceFor(state, history = []) {
  const evidence = {}
  function visit(value, path, depth = 0) {
    if (depth > 7 || Object.keys(evidence).length >= 1800) return
    if (value === null || ['number', 'boolean'].includes(typeof value)) evidence[path] = value
    else if (typeof value === 'string' && /(?:status|policy|preset|reason|type|engine)$/i.test(path)) evidence[path] = value.slice(0, 120)
    else if (Array.isArray(value)) value.slice(0, 30).forEach((v, i) => visit(v, `${path}[${i}]`, depth + 1))
    else if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => visit(v, path ? `${path}.${k}` : k, depth + 1))
  }
  for (const key of ['runId', 'revision', 'time', 'status', 'preset', 'config', 'analytics', 'vehicles', 'lastRoute', 'benchmarkComparisons']) visit(state[key], key)
  visit((state.incidents || []).slice(-20), 'recentIncidents')
  visit(history, 'history')
  return evidence
}
export function renderAnalysis(state, evidence, analysis, language = 'en', provider = 'openai', providerError) {
  const ar = language === 'ar'
  const facts = analysis.facts.filter((key) => Object.hasOwn(evidence, key))
  const answer = [provider === 'offline' ? (ar ? 'ملخص محلي من البيانات المسجلة — دون استخدام OpenAI.' : 'Local summary of recorded data — OpenAI was not used.') : (ar ? 'تحليل OpenAI؛ الحقائق أدناه مرتبطة بسجل المحاكاة.' : 'OpenAI analysis; the facts below cite simulation records.'),
    ar ? 'حقائق مسجلة:' : 'Recorded facts:', ...facts.map((key) => `${key} = ${JSON.stringify(evidence[key])}`),
    ar ? 'فرضيات (غير مثبتة):' : 'Hypotheses (unverified):', ...analysis.hypotheses,
    ar ? 'توصيات (لم تُطبّق):' : 'Recommendations (not applied):', ...analysis.recommendations].join('\n')
  return { answer, provider, providerError, runId: state.runId, revision: state.revision, evidence: Object.fromEntries(facts.map((key) => [key, evidence[key]])), analysis }
}
export function offlineAnalysis(state, history = [], language = 'en', providerError) {
  const evidence = evidenceFor(state, history), ar = language === 'ar'
  const facts = Object.keys(evidence).filter((key) => /^(runId|revision|time|status)$|^analytics\.(total|pending|active|resolved|arrivals|averageResponse|utilization)$|^benchmarkComparisons.*summary.*(policy|responseSamples|meanResponse|completionRate)$/.test(key)).slice(0, 35)
  return {status: 200, body: renderAnalysis(state, evidence, {facts, hypotheses: [ar ? 'لا يمكن استنتاج أسباب التأخير سببيًا من هذا الملخص وحده.' : 'This summary alone does not establish causal reasons for delays.'], recommendations: [ar ? 'قارن سياسات الإرسال في معمل التجارب بنفس البذور والمدة، وراجع عدد عينات الوصول قبل المقارنة.' : 'Compare dispatch policies in Benchmark Lab using identical seeds and duration; inspect arrival sample counts before comparing.']}, language, 'offline', providerError)}
}
export function analysisSchema(evidence) {
  return {type: 'json_schema', name: 'nexus_analysis', strict: true, schema: {type: 'object', additionalProperties: false, properties: {facts: {type: 'array', items: {type: 'string', enum: Object.keys(evidence)}}, hypotheses: {type: 'array', items: {type: 'string'}}, recommendations: {type: 'array', items: {type: 'string'}}}, required: ['facts', 'hypotheses', 'recommendations']}}
}
export function validateAnalysis(value, evidence) {
  if (!value || Object.keys(value).sort().join() !== 'facts,hypotheses,recommendations' || !['facts','hypotheses','recommendations'].every((key) => Array.isArray(value[key]) && value[key].length <= 40 && value[key].every((v) => typeof v === 'string' && v.length <= 2000)) || value.facts.some((key) => !Object.hasOwn(evidence, key))) throw Error('invalid structured output')
  return value
}
