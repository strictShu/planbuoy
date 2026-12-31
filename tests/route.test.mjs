import { test } from 'node:test'
import assert from 'node:assert/strict'
import { canContinue,homePlan,routeReview,projectLabel } from '../src/features/home/home.ts'

function sample(){
  const tasks=['a','b','c','d'].map((id,date)=>({project:'P',id,title:id,next:'核对依据',date,status:'进行中'}))
  const steps=tasks.slice(0,3).map(({id},i)=>({taskId:id,code:id,mode:'active',priority:i?'P0':'P1',why:'先核实断点'}))
  const plan={project:'P',start:'S',phases:[{code:'S',steps,note:'首版清单'}]}
  return {tasks,steps,plan,read:point=>routeReview(plan,tasks,point)}
}
test('未定位时按优先级和原顺序单独建议，浏览和更新时间不写入位置',()=>{
  const {plan,read,tasks}=sample()
  assert.equal(read().position,undefined)
  assert.equal(read().suggestion.task.id,'b')
  tasks.reverse()
  assert.equal(read().suggestion.task.id,'b')
  plan.cursor='a'
  assert.equal(read().position.task.id,'a')
  assert.equal(read().suggestion.task.id,'a')
  plan.cursor='absent'
  assert.equal(read().position,undefined)
  assert.equal(plan.cursor,'absent')
  assert.equal(homePlan([plan,{...plan}],tasks,'P'),undefined)
  assert.equal(homePlan([plan,{...plan}],tasks,'P',{current:tasks[1],stack:[]}),undefined)
})
test('插单优先于 cursor，返回点不当作当前建议',()=>{
  const {read,tasks,plan}=sample()
  plan.cursor='a'
  const p={current:tasks[2],stack:[tasks[1]]}
  assert.equal(read(p).suggestion.task.id,'c')
  p.current=tasks[3]
  assert.equal(read(p).returning.task.id,'b')
  assert.equal(read(p).suggestion,undefined)
  assert.equal(plan.cursor,'a')
})
test('等待条件、待决、暂缓、资料缺口、无来源、跨项目和未验收前置均不抢位',()=>{
  const {read,tasks,steps,plan}=sample()
  const point={current:tasks[0],stack:[]}
  for (const patch of [{mode:'observe'},{mode:'deferred'},{mode:'planned'},{after:['b']},{after:['missing']},{why:''}]){
    const original=steps[0]
    steps[0]={...original,...patch}
    assert.equal(read(point).suggestion,undefined)
    assert.equal(read().suggestion.task.id,'b')
    steps[0]=original
  }
  for(const patch of [{status:'等我确认'},{question:'是否继续'},{next:'下次升级再检查'},{next:'一旦恢复再检查'},{deps:['d']},{document:{state:'变化待核实'}},{project:'Q'},{demo:true}]){
    const original=tasks[0]
    tasks[0]={...original,...patch}
    assert.equal(read(point).suggestion,undefined)
    tasks[0]=original
  }
  plan.phases[0].note=''
  assert.equal(read().suggestion,undefined)
  tasks[0].document={state:'已核对',section:'规划'}
  steps[0].after=['b']
  tasks[1].status='已完成'
  assert.equal(read(point).suggestion.task.id,'a')
  assert.match(read().summary(plan.phases[0]),/已完成 1/)
})

test('本人完成 C1 解除两种依赖，独立建议 C2，不改关注也不越过返回关系',()=>{
  const {read,tasks,steps,plan}=sample()
  steps.forEach((s,i)=>s.code='C'+(i+1))
  steps[1].after=['C1']
  tasks[1].deps=['a']
  plan.cursor='c'
  const point={current:tasks[0],stack:[]}
  assert.deepEqual(read(point).index.get(steps[1]).missing,['C1'])
  tasks[0].status='已完成'
  const before=structuredClone({plan,point,tasks})
  const review=read(point)
  assert.equal(review.position.step.code,'C1')
  assert.equal(review.suggestion.step.code,'C2')
  assert.deepEqual(review.suggestion.missing,[])
  assert.deepEqual({plan,point,tasks},before)
  point.stack=[tasks[2]]
  assert.equal(read(point).returning.step.code,'C3')
  assert.equal(read(point).suggestion,undefined)
  point.stack=[]
  assert.equal(read({...point,from:tasks[3]}).suggestion.step.code,'C2')
  point.current.intent='临时插单'
  assert.equal(read(point).suggestion,undefined)
})

test('从 B4 返回后保留 C1 安排，筛选合格后继后才判断唯一性',()=>{
  const {read,tasks,steps}=sample()
  const [current,child,other,previous]=tasks
  const point={current,from:previous,stack:[]}
  current.agent='Claude Code'
  current.next='由 Codex 核对交付依据。验收后接上文档。'
  steps[0].code='C1'
  steps[1].code='C2'
  steps[1].after=['C1']
  steps[2].code='E1'
  steps[2].after=['C1']
  steps[2].mode='planned'
  child.deps=[current.id]
  const original=structuredClone({tasks,steps})
  assert.equal(read(point).suggestion.action,'核对交付依据')
  assert.equal(read(point).suggestion.delegate,'Codex')
  assert.equal(read(point).successor.step.code,'C2')
  assert.deepEqual({tasks,steps},original)
  steps[2].mode='active'
  assert.equal(read(point).successor,undefined)
  for(const patch of [{status:'已阻塞'},{status:'等我确认'},{status:'已完成'},{question:'是否继续'},{deps:['missing']},{intent:'临时插单'},{next:'等下一次机会'},{document:{state:'未核对'}}]){
    tasks[2]={...other,...patch}
    assert.equal(read(point).successor.step.code,'C2')
    tasks[2]=other
  }
  for(const patch of [{mode:'observe'},{mode:'deferred'},{mode:undefined},{after:['C1','unknown']},{taskId:undefined},{why:''}]){
    steps[2]={...original.steps[2],mode:'active',...patch}
    assert.equal(read(point).successor.step.code,'C2')
  }
  assert.equal(read({...point,stack:[previous]}).successor,undefined)
  assert.deepEqual(read(point).outside.map(t=>t.id),['d'])
  current.next='核对交付依据'
  assert.equal(read(point).suggestion.delegate,'')
  current.status='等我确认'
  assert.equal(read(point).successor,undefined)
})

test('首句安排决定当前动作，后句条件保留在任务里，C2 仅作验收后预览',()=>{
  const {tasks,steps,read}=sample()
  const [current,child,other,previous]=tasks
  const point={current,stack:[],from:previous}
  steps[0].code='C1'
  Object.assign(steps[1],{code:'C2',after:['C1']})
  Object.assign(steps[2],{code:'E1',mode:'planned',after:['C1']})
  child.deps=[current.id]
  child.next='请 Claude Code 找回资料。等待真实事件后再核对。'
  current.agent='Claude Code'
  for(const suffix of ['。同名分支有歧义时再请人确认。','；等待真实事件后再复查。','; 设备就绪后再验证。','。验收后接续文档。']){
    current.next='由 Codex 核对整图改名，保留原位置'+suffix
    const saved=structuredClone(tasks)
    const review=read(point)
    assert.equal(canContinue(current),true)
    assert.equal(review.suggestion.action,'核对整图改名，保留原位置')
    assert.equal(review.suggestion.delegate,'Codex')
    assert.equal(review.successor.step.code,'C2')
    assert.equal(review.successor.action,'找回资料')
    assert.equal(read({...point,stack:[other]}).successor,undefined)
    assert.deepEqual(tasks,saved)
  }
  for(const next of ['由 Codex 等用户验收。核对整图。','交给 Claude Code 等待真实事件。再验证。',
    '建议由 Codex 本人验收后再核实。','请 Codex 同名分支有歧义时再请人确认。','等用户确认。请 Codex 继续。']){
    current.next=next
    assert.equal(canContinue(current),false,next)
    assert.equal(read(point).suggestion,undefined,next)
    assert.equal(read(point).successor,undefined,next)
  }
  current.next='由 Codex 核对整图。出错时再复查。'
  current.question='采用新名称吗？'
  assert.equal(canContinue(current),false)
  assert.equal(read(point).suggestion,undefined)
  delete current.question
  current.status='等我确认'
  assert.equal(read(point).suggestion,undefined)
  current.status='已完成'
  assert.equal(read(point).suggestion.step.code,'C2')
  assert.equal(read({...point,stack:[other]}).suggestion,undefined)
})

test('仅唯一正式路线能提供名称，重名项目可区分，普通项目使用原名',()=>{
  const project='接续-0abc1234',second='接续-fedc1234'
  const route={project,title:'PlanBuoy 1.0 开发路线'}
  const plans=[route,{...route,demo:true,title:'示例开发路线'}]
  assert.equal(projectLabel(project,plans),'PlanBuoy')
  assert.equal(projectLabel('接续-个人',plans),'接续-个人')
  assert.notEqual(projectLabel(project,plans,['PlanBuoy']),'PlanBuoy')
  assert.match(projectLabel(project,[...plans,route]),/^接续项目/)
  assert.match(projectLabel(project,[{...route,title:'临时笔记'}]),/^接续项目/)
  plans.push({...route,project:second})
  assert.notEqual(projectLabel(project,plans),projectLabel(second,plans))
  assert.equal(route.project,project)
})
