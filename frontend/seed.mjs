import {weeks, roster, lineup} from './league.ts'
import {writeFileSync} from 'node:fs'
const schedule=weeks.map(({matches},week)=>({
  pool:Array.from({length:12},(_,i)=>({...roster(i+1,week,0).find(p=>p.off),team:i+1})),
  matches:Object.fromEntries(matches.map(m=>[m.a,{...m,groups:lineup(m,week,0)}]))
}))
writeFileSync('schedule.json',JSON.stringify(schedule))
