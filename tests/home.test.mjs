import {test} from 'node:test'
import assert from 'node:assert/strict'
import {canContinue,confirmation,homeGroups,homePreview} from '../src/features/home/home.ts'

test('主线、插单与并行目标均只出现一次，按已提交的状态分组',()=>{
  const tasks=Array.from({length:7},(_,i)=>({id:String(i),date:i,status:'进行中'}))
  tasks.push({...tasks[1]}, {id:'x',status:'已阻塞',note:'暂缓'}, {id:'y',status:'已阻塞'},
    {id:'z',status:'待办'}, {id:'done',status:'已完成'}, {id:'demo',status:'等我确认',demo:true})
  const first=homeGroups(tasks,'0','1',true)
  assert.deepEqual(first.current.map(t=>t.id),['1','6','5','4','3','2','0'])
  assert.deepEqual(first.blocked.map(t=>t.id),['x','y'])
  tasks[0].status='等我确认'
  const second=homeGroups(tasks,'0','1',true)
  assert.deepEqual(second.waiting.map(t=>t.id),['0'])
  assert.equal(second.current.length,6)
  assert.deepEqual(second.owed.map(t=>t.id),['z'])
})

test('普通关注和个人主线均不置顶，只有当前插单优先',()=>{
  const tasks=[1,3,2].map(date=>({date,id:String(date),status:'进行中',question:'请核对'}))
  for (const current of ['1','2']) {
    const groups=homeGroups(tasks,'1',current)
    assert.deepEqual(groups.current.map(t=>t.date),[3,2,1])
    assert.equal(groups.waiting.length,0)
  }
  tasks[2].intent='临时插单'
  assert.deepEqual(homeGroups(tasks,'1','2').current.map(t=>t.date),[2,3,1])
  assert.deepEqual(homeGroups(tasks,'1','1').current.map(t=>t.date),[3,2,1])
  assert.deepEqual(tasks.map(t=>t.date),[1,3,2])
})

test('确认问题优先，空白回退下一步，均无内容时明确缺失',()=>{
  assert.equal(confirmation({question:'原问题',next:'下一步'}),'原问题')
  assert.equal(confirmation({question:' ',next:'复核变更'}),'复核变更')
  assert.equal(confirmation({}),'未注明确认内容')
})

test('首页最多两行，插单或近期优先，主线只出现一次，原顺序保留',()=>{
  const rows=['插单','并行','主线'].map(id=>({id}))
  assert.deepEqual(homePreview(rows,'主线'),[rows[0],rows[2]])
  assert.deepEqual(homePreview(rows,'插单'),rows.slice(0,2))
  assert.deepEqual(homePreview(rows,'已阻塞'),rows.slice(0,2))
  assert.deepEqual(homePreview(rows.slice(2),'主线'),[rows[2]])
  assert.deepEqual(homePreview([],'主线'),[])
  assert.deepEqual(rows.map(t=>t.id),['插单','并行','主线'])
})

import { pickup, pickupPosition } from '../src/features/home/home.ts'
test('明确接续优先于最近汇报，路线只沿同项目的显式引用定位',()=>{
 const tasks=['M','A','B','C','D'].map((id,date)=>({id,date,project:'P',status:'进行中'}))
 const stack=[{task:'B',version:2},{task:'A',version:1}]
 const binding={key:{project:'P',continuation:{version:3,current:'C',stack}}}
 const point=pickup(tasks,binding,'P')
 assert.deepEqual(point.stack.map(t=>t.id),['B','A'])
 const plans=['Q','P'].map(project=>({project,cursor:'M',phases:[{steps:[{taskId:'A'}]}]}))
 assert.equal(pickupPosition(plans,point).plan.project,'P')
 assert.equal(plans[1].cursor,'M')
 binding.key.continuation={version:5,current:'A',stack:[],from:'B',leftVersion:1}
 tasks[1].date=3
 assert.equal(pickup(tasks,binding,'P').changed,true)
 assert.deepEqual(homePreview(homeGroups(tasks,'M','A',false,true).current,'M').map(t=>t.id),['A','M'])
 tasks[2].project='Q'
 assert.equal(pickup(tasks,binding,'P'),undefined)
 assert.equal(pickup(tasks,{},'P'),undefined)
})

test('继续条件与本人决定不触发立即处理，明确下一步可继续',()=>{
  const active={title:'提醒',status:'进行中',next:'核对两条提醒'}
  for(const next of [' 下次有真实待决问题时，核对提醒','授权之后再查','待确认','仅在升级时','有权限后才开始','等待真实事件','  ',undefined])
    assert.equal(canContinue({...active,next}),false)
  for(const status of ['等我确认','已阻塞','待办','已完成'])
    assert.equal(canContinue({...active,status}),false)
  assert.equal(canContinue({...active,title:'标题未公开'}),false)
  assert.equal(canContinue(active),true)
})
