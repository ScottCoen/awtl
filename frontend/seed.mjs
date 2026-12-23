import {weeks,roster,cards,names} from './preview.ts'
import {writeFileSync} from 'node:fs'
const teams=names.map((_,i)=>roster(i+1,0,0).map(({name,full})=>({name,full,approved:true})))
const calendar=weeks.map(({date,matches},w)=>({
 date:'2027-05-'+[10,17,24][w],
 off:teams.map((_,i)=>roster(i+1,w,0).find(p=>p.off).name),
 matches:matches.map(({a,b,course,nine,first,second})=>({a,b,course,nine,first,second}))
}))
writeFileSync('schedule.json',JSON.stringify({year:2027,title:'2027 preview',cards,teams,weeks:calendar,breaks:[],rules:{base:36,percent:96},captains:{}}))

