import { test } from 'node:test'
import assert from 'node:assert/strict'
import { reviewStructure, structure, structureRequest } from '../src/structure.ts'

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

import { linkNode, linkedNodes } from '../src/structure.ts'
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

import { renameNode, renameCapability } from '../src/structure.ts'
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
