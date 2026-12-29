// Code revisions identify the work being tested. They are independent of the
// workspace's optimistic concurrency version, and ordered by accepted reports.
export type EvidenceInput = { module?: string; revision?: string; environment?: string; proof?: string }
export type Evidence = Required<EvidenceInput> & { agent: string; at: number }
export type Check = {
  module: string
  revision: string
  environment: string
  state: '已实现' | '已验证' | '待复验'
  previous?: Evidence
}
export function updateEvidence(history: Evidence[] | undefined, input: EvidenceInput, agent: string, at: number) {
  const module = input.module?.trim() || '',
    revision = input.revision?.trim() || ''
  const environment = input.environment?.trim() || '',
    proof = input.proof?.trim() || ''
  if (!module && !revision && !environment && !proof) return history
  if (!module || !revision) throw Error('请同时填写改动模块和代码版本')
  if (!!environment !== !!proof) throw Error('验证环境和通过依据需要一起填写')
  if (
    module.length > 60 ||
    revision.length > 100 ||
    environment.length > 40 ||
    proof.length > 800 ||
    /[\r\n]/.test(module + revision + environment)
  )
    throw Error('请缩短模块、版本或验证记录，名称应为单行')
  const relevant = (history || []).filter((x) => x.module === module)
  const last = relevant.at(-1)
  if (last && last.revision !== revision && relevant.some((x) => x.revision === revision))
    throw Error('这是历史版本，请核对当前版本。回滚需使用新版本号')
  if (
    last?.revision === revision &&
    (!proof || relevant.some((x) => x.revision === revision && x.environment === environment && x.proof === proof))
  )
    return history
  return [...(history || []), { module, revision, environment, proof, agent, at }]
}
export function checks(history?: Evidence[]): Check[] {
  const modules = new Map<string, { revision: string; results: Map<string, Evidence> }>()
  for (const e of history || []) {
    const group = modules.get(e.module) ?? { revision: e.revision, results: new Map<string, Evidence>() }
    group.revision = e.revision
    if (e.proof) group.results.set(e.environment, e)
    modules.set(e.module, group)
  }
  const items: Check[] = []
  for (const [module, { revision, results }] of modules) {
    if (!results.size) items.push({ module, revision, environment: '', state: '已实现' })
    for (const [environment, previous] of results)
      items.push({
        module,
        revision,
        environment,
        previous,
        state: previous.revision === revision ? '已验证' : '待复验',
      })
  }
  return items.sort((a, b) => Number(b.state === '待复验') - Number(a.state === '待复验'))
}
export function evidenceText(history?: Evidence[]) {
  return checks(history)
    .map((x) =>
      [
        x.state,
        x.module,
        x.revision,
        x.environment,
        x.previous ? '依据（' + x.previous.revision + '）' + x.previous.proof : '暂无验证依据',
      ]
        .filter(Boolean)
        .join(' · '),
    )
    .join('\n')
}
