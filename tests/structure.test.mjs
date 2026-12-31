import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reviewStructure, structure, structureRequest } from '../src/features/structure/structure.ts'

const empty = {text:'', offsets:{}}
test('路径规范化、去重与纯换序保持原文', () => {
  const review = reviewStructure(empty, '领域＞入口\n领域 > 入口\n领域>出口', false, 'A')
  assert.deepEqual(review.added,['领域 > 入口','领域 > 出口'])
  const reordered = reviewStructure(review.model, '领域>出口\n领域>入口', false, 'A')
  assert.equal(reordered.changed,false)
  assert.deepEqual(reordered.model,review.model)
})
test('错误定位包含空行，不截断、不串用语法', () => {
  for(const bad of ['无分隔符','A >> B','A -> B','A → B','A > '+'字'.repeat(49),Array(9).fill('A').join('>')])
    assert.throws(()=>reviewStructure(empty,'A>B\n\n'+bad,false,'A'),/第 3 行/)
  assert.throws(()=>reviewStructure(empty,'A > B',true,'A'),/第 1 行/)
  assert.throws(()=>reviewStructure(empty,'A>B\n'.repeat(2501),false,'A'),/10000/)
})
test('延长通过分支时，拒绝仍在第二行且保留手调偏移', () => {
  const start = '发现可选商品 → 提交选品申请 → 平台审核 → '
  const yes = start+'审核通过 → 确认引入商城'
  const no = start+'审核拒绝'
  const before = {text:[yes,no].join('\n'), offsets:{'[3,"审核拒绝"]':{x:8,y:12}}}
  const update = [yes+' → 引入成功',yes+' → 引入失败',no].join('\n')
  const result = reviewStructure(before,update,true,'CPX')
  assert.deepEqual(result.removed,[yes])
  assert.equal(result.added.length,2)
  for (const m of [before,result.model]) {
    const node = structure(m.text,true,'CPX').points.find(p=>p.label==='审核拒绝')
    assert.equal(node.y,158)
    assert.equal(node.y+m.offsets[node.id].y,170)
  }
  assert.deepEqual(reviewStructure(result.model,yes,true,'CPX').model.offsets,{})
})
test('整理请求只包含对应语法及授权范围',()=>{
  for(const process of [true,false]){
    const request=structureRequest(process)
    for (const phrase of ['授权','结构区外','出处','推断','私有',process?'→':'>']) assert.ok(request.includes(phrase))
  }
})

import { linkNode, linkedNodes } from '../src/features/structure/structure.ts'
test('同层同名流程按前缀关联，分支合并或拆分时偏移跟随原路径',()=>{
  const old = {text:'甲 → 审核',offsets:{'[1,"审核"]':{x:7,y:19}}}
  const t = {project:'A',id:'T1'}
  const path = '["甲","审核"]'
  const linked = linkNode(old,'A','process',path,t,true)
  assert.ok(linked)
  assert.equal(linkNode(linked,'A','process',path,t,true),undefined)
  assert.equal(linkNode(old,'A','product',path,t,true),undefined)
  assert.equal(linkNode(old,'B','process',path,t,true),undefined)
  const split=reviewStructure(linked,'乙 → 审核\n甲 → 审核',true,'A')
  assert.deepEqual(split.lost,[])
  assert.deepEqual(split.model.offsets,{[path]:{x:7,y:19}})
  assert.deepEqual(split.model.nodeTasks,{[path]:['T1']})
  assert.equal(structure(split.model.text,true,'A').points.length,4)
  assert.deepEqual(reviewStructure(split.model,old.text,true,'A').model,linked)
  const renamed = reviewStructure(split.model,'乙 → 审核',true,'A')
  assert.deepEqual(renamed.lost,[[path,['T1']]])
  assert.deepEqual(renamed.model.offsets,{})
  assert.deepEqual(renamed.model.nodeTasks,{})
  assert.deepEqual(linkedNodes({'["A","process"]':linked},t),[{lens:'process',path}])
  assert.deepEqual(linkNode(linked,'A','process',path,t,false).nodeTasks,{})
})

import { renameNode, renameCapability } from '../src/features/structure/structure.ts'
const key = (...parts) => JSON.stringify(parts)

test('产品领域改名迁移子树、多任务、原始知识库名和偏移，仅影响所选分支',()=>{
  const old=key('工程','甲'),leaf=key('工程','甲','审核'),other=key('工程','乙','审核')
  const model={
    text:'甲 > 审核 > 开始\n乙 > 审核\n甲 > 结束',
    offsets:{[leaf]:{x:24,y:7},[other]:{x:-4,y:10}},
    nodeTasks:{[old]:['T1'],[leaf]:['T1','T2'],[other]:['T3']},
    sourceNames:{[leaf]:'旧审核'},aliases:{订单:'交易'}
  }
  const before=structuredClone(model)
  const first=renameNode(model,'工程',false,old,'甲','新甲')
  const second=renameNode(first.model,'工程',false,first.target,'新甲','第三版')
  const target=key('工程','第三版','审核')
  assert.deepEqual(model,before)
  assert.equal(second.model.text,'第三版 > 审核 > 开始\n乙 > 审核\n第三版 > 结束')
  assert.deepEqual(second.model.sourceNames,{[second.target]:'甲',[target]:'旧审核'})
  assert.deepEqual(second.model.nodeTasks,{[second.target]:['T1'],[target]:['T1','T2'],[other]:['T3']})
  assert.deepEqual(second.model.offsets,{[target]:model.offsets[leaf],[other]:model.offsets[other]})
  const changed=reviewStructure(second.model,'乙 > 审核\n第三版 > 结束',false,'工程')
  assert.deepEqual(changed.lost,[[target,['T1','T2']]])
  assert.deepEqual(changed.model.sourceNames,{[second.target]:'甲'})
  assert.deepEqual(changed.model.aliases,model.aliases)
  assert.deepEqual(renameNode(second.model,'工程',false,second.target,'第三版','甲').model,model)
  for(const name of ['乙','甲','  ','甲\n乙','甲 > 乙','丙→丁','字'.repeat(49)])
    assert.throws(()=>renameNode(model,'工程',false,old,'甲',name))
  assert.throws(()=>renameNode(model,'工程',false,key('工程'),'工程','别名'))
  assert.throws(()=>renameNode(model,'工程',false,old,'旧甲','新甲'))
  assert.throws(()=>renameNode(model,'另一工程',false,old,'甲','别名'))
})

test('同名流程跨分支分合时两侧的旧偏移编号均正确迁移',()=>{
  const a=key('甲','审核'),b=key('乙','核对')
  const model={text:'甲 → 审核 → 结束\n乙 → 核对 → 结束',
    offsets:{[key(1,'审核')]:{x:1,y:2},[key(1,'核对')]:{x:3,y:4}},
    nodeTasks:{[a]:['1'],[b]:['2'],[key('甲','审核','结束')]:['3']}}
  const result=renameNode(model,'工程',true,a,'审核','核对')
  assert.deepEqual(result.model.offsets,{[key('甲','核对')]:{x:1,y:2},[b]:{x:3,y:4}})
  assert.deepEqual(result.model.nodeTasks[key('甲','核对','结束')],['3'])
  assert.deepEqual(renameNode(result.model,'工程',true,result.target,'核对','审核').model.offsets,model.offsets)
  assert.throws(()=>renameNode(model,'工程',true,key('甲'),'甲','乙'))
})

test('自动全景仅保存别名，拒绝原名、显示名和过期选择冲突',()=>{
  const groups=['甲','乙','丙'].map(name=>({name}))
  const model=renameCapability(empty,groups,'甲','甲','新甲')
  assert.deepEqual(model,{...empty,aliases:{甲:'新甲'}})
  for(const name of ['甲','新甲','丙'])assert.throws(()=>renameCapability(model,groups,'乙','乙',name))
  assert.throws(()=>renameCapability(model,groups,'甲','甲','再改'))
  assert.deepEqual(renameCapability(model,groups,'甲','新甲','甲').aliases,{})
})

import { reviewMerge } from '../src/features/structure/structure.ts'
test('完整子树唯一且同父时预选，支持撤销、改选、重开和重复导入',()=>{
  const from=key('P','原名'), to=key('P','新名'), leaf=key('P','原名','资料')
  const old={text:'原名 > 资料\n原名 > 任务\n其他 > 资料',
    offsets:{[leaf]:{x:8,y:4}},sourceNames:{[from]:'首名',[leaf]:'首叶'},
    nodeTasks:{[from]:['1','2'],[leaf]:['3']},aliases:{保持:'别名'}}
  const input='新名 > 任务\n其他 > 资料\n新名 > 资料\n另一个 > 资料'
  const original=structuredClone(old)
  const out=reviewMerge(old,input,false,'P')
  assert.equal(out.rows[0].suggestion,to)
  assert.equal(out.rows[0].choice,to)
  assert.equal(out.pending,false)
  assert.equal(out.conflict,'')
  assert.deepEqual(out.lost,[])
  const dest=key('P','新名','资料')
  assert.deepEqual(out.model.offsets,{[dest]:{x:8,y:4}})
  assert.deepEqual(out.model.nodeTasks,{[to]:['1','2'],[dest]:['3']})
  assert.deepEqual(out.model.sourceNames,{[to]:'首名',[dest]:'首叶'})
  assert.equal(out.migration.get(leaf),dest)
  const again=reviewMerge(JSON.parse(JSON.stringify(out.model)),input,false,'P')
  assert.equal(again.changed,false)
  assert.deepEqual(again.model,out.model)
  assert.deepEqual(again.rows,[])
  assert.equal(reviewMerge(old,input,false,'P',{[from]:''}).pending,true)
  const other=key('P','另一个')
  assert.deepEqual(reviewMerge(old,input,false,'P',{[from]:other}).model.nodeTasks[other],['1','2'])
  assert.equal(reviewMerge(old,input,false,'P',{[from]:'delete'}).lost.length,2)
  assert.deepEqual(old,original)
})

test('叶子单一增删不猜配，父子同时改名按原路径逐层选择，跨父或多对一拒绝',()=>{
  const a=key('P','甲'),b=key('P','乙'),x=key('P','丙'),y=key('P','丁')
  const leaf=key('P','甲','审核'),dest=key('P','丙','校验')
  const old={text:'甲 > 审核\n乙 > 审核',offsets:{},nodeTasks:{[leaf]:['A'],[b]:['B']}}
  const input='丙 > 校验\n丁 > 审核'
  const read=choices=>reviewMerge(old,input,false,'P',choices)
  assert.ok(read().rows.every(row=>!row.suggestion))
  assert.ok(read({[a]:x,[b]:x}).conflict)
  assert.ok(read({[a]:x,[leaf]:key('P','丁','审核')}).conflict)
  const partial=read({[a]:x,[b]:y})
  assert.equal(partial.pending,true)
  assert.equal(partial.rows.find(row=>row.from===leaf).choice,'')
  const mapped=read({[a]:x,[b]:y,[leaf]:dest})
  assert.equal(mapped.conflict,'')
  assert.deepEqual(mapped.model.nodeTasks,{[dest]:['A'],[y]:['B']})
  assert.deepEqual(mapped.model.sourceNames,{[x]:'甲',[y]:'乙',[dest]:'审核'})
  assert.deepEqual(reviewMerge(empty,input,false,'P').rows,[])
  assert.equal(reviewMerge(old,'',false,'P').lost.length,2)
})

test('流程路径同名分支隔离，旧位置切换存储键，结构竞争与换父不能自动映射',()=>{
  const left=key('甲','审核'),right=key('乙','审核')
  const old={text:'甲 → 审核 → 结束\n乙 → 审核 → 结束',
    offsets:{[left]:{x:3,y:6},[right]:{x:4,y:8}},nodeTasks:{[left]:['A'],[right]:['B']}}
  const out=reviewMerge(old,'甲 → 复核 → 结束\n乙 → 审核 → 结束',true,'P')
  assert.equal(out.rows[0].suggestion,key('甲','复核'))
  assert.deepEqual(out.model.offsets,{[key(1,'复核')]:{x:3,y:6},[key(1,'审核')]:{x:4,y:8}})
  assert.deepEqual(out.model.nodeTasks,{[key('甲','复核')]:['A'],[right]:['B']})
  const multiple=reviewMerge(old,'甲 → 复核 → 结束\n甲 → 检查 → 结束\n乙 → 审核 → 结束',true,'P')
  assert.equal(multiple.pending,true)
  assert.equal(multiple.rows[0].suggestion,undefined)
  const moved=reviewMerge(old,'甲 → 审核 → 结束\n甲 → 复核 → 结束',true,'P')
  assert.deepEqual(moved.rows,[])
  assert.deepEqual(moved.lost,[[right,['B']]])
})

test('700 行整图批量改名一次迁移，真实增删与改名分开计数',()=>{
  const lines=prefix=>Array.from({length:700},(_,i)=>prefix+i+' > 子'+i).join('\n')
  const old=key('P','旧699','子699'),dest=key('P','新699','子699')
  const before={text:lines('旧'),nodeTasks:{[old]:['A','B']},offsets:{[old]:{x:9,y:10}}}
  const review=reviewMerge(before,lines('新'),false,'P')
  assert.equal(review.renamed,700)
  assert.equal(review.added.length+review.removed.length,0)
  assert.deepEqual(review.model.offsets[dest],before.offsets[old])
  assert.deepEqual(review.model.nodeTasks[dest],['A','B'])
  assert.equal(review.rows[0].options,review.rows[699].options)
})
