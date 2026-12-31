import type { Model, Point } from '../../shared/models'
export type { Model, Point }
export function structure(text:string, process:boolean, project:string) {
  const nodes = new Map<string, { id:string; path:string; label:string; level:number }>()
  const edges = new Map<string, [string,string]>()
  const rows = paths(text,process)
  // A legacy step key is safe only if all occurrences share the same prefix.
  const prefixes = new Map<string,string>()
  if (process) for (const parts of rows.values()) {
    parts.forEach((label,level) => {
      const key = JSON.stringify([level,label])
      const path = JSON.stringify(parts.slice(0,level+1))
      prefixes.set(key, prefixes.has(key) && prefixes.get(key) !== path ? '' : path)
    })
  }
  for (const parts of rows.values()) {
    if (!process) parts.unshift(project)
    let parent = ''
    parts.forEach((label,level)=>{
      const path = JSON.stringify(parts.slice(0,level+1))
      const old = JSON.stringify([level,label])
      const id = process && prefixes.get(old) === path ? old : path
      nodes.set(id,{ id,path,label,level })
      if (parent) edges.set(JSON.stringify([parent,id]),[parent,id])
      parent = id
    })
  }
  const columns = Array.from({length:9},(_,level)=>[...nodes.values()].filter(n=>n.level===level))
  const width = Math.max(...columns.map(c=>c.length),1)
  const points = columns.flatMap(col=>col.map((node,i)=>({
    ...node, x:process?100+node.level*216:100+(i+(width-col.length)/2)*196,
    y:process?60+(i+(width-col.length)/2)*98:60+node.level*104,
  })))
  return {points,edges:[...edges.values()]}
}

function paths(text: string, process: boolean, validateInput = false) {
  const unique = new Map<string, string[]>()
  for (const [index, raw] of text.split(/\r?\n/).entries()) {
    const line = raw.trim()
    if (!line) continue
    const parts = line.split(process ? /→|->/ : /[>＞]/).map(part => part.trim())
    const wrongArrow = validateInput && (process ? /[>＞]/.test(line.replaceAll('->','')) : /→|->/.test(line))
    if (wrongArrow || parts.length < 2 || parts.length > 8 || parts.some(v => !v || v.length > 48))
      throw Error(`第 ${index+1} 行：请用 ${process ? '→ 或 ->' : '> 或 ＞'} 分隔 2 到 8 项，每项 1 到 48 字。`)
    unique.set(JSON.stringify(parts), parts)
  }
  return unique
}

export function reviewStructure(before: Model, input: string, process: boolean, project: string) {
  if (input.length > 10000) throw Error('结构超过 10000 字，请精简后再保存。')
  const prior = paths(before.text, process)
  const next = paths(input, process, true)
  const join = (parts: string[]) => parts.join(process ? ' → ' : ' > ')
  const difference = (a: typeof next, b: typeof next) =>
    [...a].filter(([key]) => !b.has(key)).map(([,parts]) => join(parts))
  const added = difference(next, prior)
  const removed = difference(prior, next)
  // A replacement path stays in its pasted branch. A reorder alone is a no-op.
  const changed = !!(added.length || removed.length)
  const text = changed ? [...next.values()].map(join).join('\n') : before.text
  if (text.length > 10000) throw Error('整理后的结构超过 10000 字，请精简后再保存。')
  const oldIds = new Map(structure(before.text, process, project).points.map(n => [n.path, n.id]))
  const points = structure(text,process,project).points
  const offsets: Record<string,Point> = {}
  const kept = new Set<string>()
  for (const node of points) {
    kept.add(node.path)
    const old = oldIds.get(node.path)
    if (old && before.offsets[old]) offsets[node.id] = before.offsets[old]
  }
  const entries = Object.entries(before.nodeTasks || {})
  const lost = entries.filter(([path]) => !kept.has(path))
  const model: Model = {...before, text, offsets}
  if (before.sourceNames) {
    model.sourceNames = Object.fromEntries(Object.entries(before.sourceNames).filter(([path])=>kept.has(path)))
  }
  if (before.nodeTasks) model.nodeTasks = Object.fromEntries(entries.filter(([path]) => kept.has(path)))
  const removedMetadata = [...oldIds].filter(([path,id])=>!kept.has(path) &&
    (before.sourceNames?.[path] || before.offsets[id]) && !before.nodeTasks?.[path]?.length).map(([path])=>path)
  return { model, added, removed, changed, lost, removedMetadata }
}

export function pathLabel(path:string, process:boolean) {
  return JSON.parse(path).join(process ? ' → ' : ' > ')
}

export function linkedNodes(diagrams:Record<string,Model> | undefined, task:{project:string; id:string}) {
  const links = []
  for (const lens of ['product','process']) {
    const model = diagrams?.[JSON.stringify([task.project,lens])]
    if (!model?.nodeTasks) continue
    for (const [path,ids] of Object.entries(model.nodeTasks)) {
      if (ids.includes(task.id)) links.push({lens,path})
    }
  }
  return links
}

export function linkNode(model:Model, project:string, lens:string, path:string,
  task:{project:string;id:string}, bind:boolean): Model | undefined {
  if (!project || task.project !== project || !['product','process'].includes(lens)) return
  try {
    if (!structure(model.text,lens==='process',project).points.some(n => n.path===path)) return
  } catch { return }
  const nodeTasks = {...model.nodeTasks}
  const ids = new Set(nodeTasks[path])
  if (ids.has(task.id) === bind) return
  if (bind) ids.add(task.id)
  else ids.delete(task.id)
  if (ids.size) nodeTasks[path] = [...ids]
  else delete nodeTasks[path]
  return {...model,nodeTasks}
}

export function structureRequest(process: boolean) {
  const syntax = process ? '业务流程，每行一条路径，例如「起点 → 分支 → 结果」' : '产品全景，每行一条领域层级，例如「领域 > 子域 > 能力」，省略项目根节点'
  return `只使用我明确授权的资料整理${syntax}。每行 2 到 8 项，每项 1 到 48 字，去重，总长不超过 10000 字。请单独给出可直接粘贴的纯文本结构区，里面只放路径，不加标题、编号、注释或代码围栏。原文出处、推断和待核实问题在结构区外分开列明。不要包含私有草稿、个人信息、凭据或未授权内容。没有授权资料时先询问，不要自行读取文件。`
}

function checkedName(input:string) {
  const name = input.trim()
  if (!name || name.length>48 || /[>＞→\p{Cc}\u2028\u2029]/u.test(input))
    throw Error('请输入 1 到 48 字的单行名称，避开路径分隔符。')
  return name
}

export function renameCapability(before:Model, groups:{name:string}[], key:string, oldName:string, input:string) {
  const name = checkedName(input)
  const aliases = new Map(Object.entries(before.aliases ?? {}))
  const display = (id:string) => aliases.get(id) ?? id
  if (before.text.trim() || groups.filter(g=>g.name===key).length!==1 || display(key)!==oldName)
    throw Error('能力已变化，请重新选择。')
  if (name===oldName) throw Error('请输入新的显示名。')
  if (groups.some(g=>g.name!==key && (g.name===name || display(g.name)===name)))
    throw Error('已有同名能力，请换一个名称。')
  if (name===key) aliases.delete(key)
  else aliases.set(key,name)
  return {...before,aliases:Object.fromEntries(aliases)}
}

// Use full path components for identity. A process layout may change its
// compact id on either branch when two labels start or stop matching.
export function renameNode(before:Model, project:string, process:boolean, path:string, oldName:string, input:string) {
  const name = checkedName(input)
  const nodes = structure(before.text,process,project).points
  const selected = nodes.find(node=>node.path===path)
  if (!selected || selected.label!==oldName) throw Error('节点已变化，请重新选择。')
  if (!process && !selected.level) throw Error('项目根节点使用项目名称。')
  if (name===oldName) throw Error('请输入新的节点名。')
  const result=renamePaths(before,project,process,new Map([[path,name]]))
  return {...result,target:result.migration.get(path)!}
}

// The original prefix is the lookup key at every depth. All renames are
// resolved together, so an ancestor edit cannot change a later match.
function renamePaths(before:Model, project:string, process:boolean, names:Map<string,string>) {
  const nodes=structure(before.text,process,project).points
  const migration=new Map<string,string>()
  const sources=new Set<string>()
  function mapped(parts:string[]) {
    return parts.map((label,index)=>names.get(JSON.stringify(parts.slice(0,index+1))) ?? label)
  }
  for (const node of nodes) {
    const to=JSON.stringify(mapped(JSON.parse(node.path)))
    migration.set(node.path,to)
    if (!process && node.level===1) sources.add(before.sourceNames?.[node.path] || node.label)
  }
  if (new Set(migration.values()).size!==nodes.length) throw Error('同一分支已有这个名称，无法合并。')
  for (const [path,name] of names) {
    if (!process && JSON.parse(path).length===2 && sources.has(name) && before.sourceNames?.[path]!==name)
      throw Error('名称与另一领域的原文定位冲突。')
  }
  const lines=Array.from(paths(before.text,process).values(),parts=>{
    const labels=process ? mapped(parts) : mapped([project,...parts]).slice(1)
    return labels.join(process?' → ':' > ')
  })
  const text=lines.join('\n')
  if (text.length>10000) throw Error('改名后结构超过 10000 字，请缩短名称。')
  const updated = structure(text,process,project).points
  const ids = new Map(updated.map(n=>[n.path,n.id]))
  const offsets:Model['offsets'] = {}
  for (const node of nodes) {
    const to = migration.get(node.path)!
    const id = ids.get(to)
    if (!id || updated.length!==nodes.length) throw Error('路径冲突，无法安全改名。')
    if (before.offsets[node.id]) offsets[id]=before.offsets[node.id]
  }
  function migrate<T>(values:Record<string,T>) {
    const result:Record<string,T> = {}
    for (const [from,value] of Object.entries(values)) {
      const to = migration.get(from)
      if (!to || Object.hasOwn(result,to)) throw Error('存在失效或重复的关联，请先核对结构。')
      result[to]=value
    }
    return result
  }
  const sourceNames = migrate(before.sourceNames ?? {})
  for (const [path,name] of names) {
    const target=migration.get(path)!
    const original=sourceNames[target] ?? JSON.parse(path).at(-1)
    if (name===original) delete sourceNames[target]
    else sourceNames[target]=original
  }
  const model:Model = {...before,text,offsets,sourceNames}
  if (before.nodeTasks) model.nodeTasks=migrate(before.nodeTasks)
  return { model, migration }
}

type Branch = {
  label:string
  path:string
  children:Map<string,Branch>
  signature:string
  tasks:Set<string>
  positions:number
  sources:number
}

function branchTree(model:Model, process:boolean, project:string, signatures:Map<string,number>) {
  function branch(label:string, path:string):Branch {
    return {label,path,children:new Map(),signature:'',tasks:new Set(),positions:0,sources:0}
  }
  const root=branch('', '[]')
  const nodes=new Map([[root.path,root]])
  for (const point of structure(model.text,process,project).points) {
    const parent=JSON.stringify(JSON.parse(point.path).slice(0,-1))
    const node=branch(point.label,point.path)
    nodes.get(parent)!.children.set(node.label,node)
    nodes.set(node.path,node)
    for (const id of model.nodeTasks?.[node.path] ?? []) node.tasks.add(id)
    if (model.offsets[point.id]) node.positions++
    if (model.sourceNames?.[node.path]) node.sources++
  }
  // Both trees share one index of exact, order-independent subtrees.
  function identify(node:Branch):number {
    const children:[string,number][]=[]
    for (const child of node.children.values()) {
      children.push([child.label,identify(child)])
      for (const id of child.tasks) node.tasks.add(id)
      node.positions+=child.positions
      node.sources+=child.sources
    }
    children.sort(([a],[b])=>a<b?-1:a>b?1:0)
    node.signature=JSON.stringify(children)
    if (!signatures.has(node.signature)) signatures.set(node.signature,signatures.size)
    return signatures.get(node.signature)!
  }
  identify(root)
  return root
}

export type MergeRow = {
  from:string
  options:string[]
  suggestion?:string
  choice:string
  required:boolean
  taskCount:number
  positions:number
  sources:number
}

function signatureCounts(node:Branch) {
  const counts=new Map<string,number>()
  for (const child of node.children.values())
    counts.set(child.signature,(counts.get(child.signature) ?? 0)+1)
  return counts
}

// Choices always use the original full path, even after an ancestor moves.
// An explicit empty choice suppresses that row's automatic proposal.
export function reviewMerge(before:Model, input:string, process:boolean, project:string,
  choices:Record<string,string> = {}) {
  const diff=reviewStructure(before,input,process,project)
  const signatures=new Map<string,number>()
  const original=branchTree(before,process,project,signatures)
  const incoming=branchTree(diff.model,process,project,signatures)
  const rows:MergeRow[]=[]
  const migration=new Map<string,string>()
  const reserved=new Set<string>()
  const names=new Map<string,string>()
  let conflict=''
  function match(old:Branch, next:Branch) {
    migration.set(old.path,next.path)
    const available=[...next.children.values()].filter(node=>!old.children.has(node.label))
    const options=available.map(node=>node.path)
    const targets=new Map(available.map(node=>[node.path,node]))
    const candidates=new Map(available.map(node=>[node.signature,node.path]))
    const oldCounts=signatureCounts(old), nextCounts=signatureCounts(next)
    for (const child of old.children.values()) {
      const unchanged=next.children.get(child.label)
      if (unchanged) {
        match(child,unchanged)
        continue
      }
      if (!available.length) continue
      const suggestion=child.children.size && oldCounts.get(child.signature)===1 && nextCounts.get(child.signature)===1
        ? candidates.get(child.signature) : undefined
      const choice=choices[child.path] ?? suggestion ?? ''
      const required=!!(child.tasks.size || child.positions || child.sources || (!process && old===original.children.get(project)))
      rows.push({from:child.path,options,suggestion,choice,required,taskCount:child.tasks.size,
        positions:child.positions,sources:child.sources})
      if (!choice || choice==='delete') continue
      const target=targets.get(choice)
      if (!target || reserved.has(choice)) {
        conflict='对应路径已失效，或多个原节点指向同一位置。请重新选择。'
        continue
      }
      reserved.add(choice)
      names.set(child.path,target.label)
      match(child,target)
    }
  }
  match(original,incoming)
  const known=new Set(rows.map(row=>row.from))
  if (Object.keys(choices).some(from=>!known.has(from)))
    conflict='节点对应关系已变化，请重新核对。'
  let result=diff
  if (names.size && !conflict) {
    try {
      const renamed=renamePaths(before,project,process,names)
      result=reviewStructure(renamed.model,input,process,project)
    } catch (error) {
      conflict=(error as Error).message
    }
  }
  const pending=rows.some(row=>row.required && !row.choice)
  return {...result,changed:diff.changed,rows,migration,pending,conflict,renamed:conflict?0:names.size}
}

