import React from 'react'
import {CalendarDays, ChevronRight} from 'lucide-react'
import './schedule.css'

// Sample assignments in tee order. Both groups start eight minutes apart.
const rounds = [
 {date:'May 10',courses:[['Door Creek','Front',[[1,2],[7,4],[3,5]]],['Meadows','Back',[[6,9],[8,10]]]]},
 {date:'May 17',courses:[['Door Creek','Back',[[1,3],[4,6]]],['Meadows','Back',[[2,5],[9,10],[7,8]]]]},
 {date:'May 24',courses:[['Door Creek','Back',[[7,3],[1,6],[2,9]]],['Meadows','Front',[[4,8],[5,10]]]]}
] as const
const tee=(minute:number)=>'4:'+String(minute).padStart(2,'0')+' PM'
const weeks=rounds.map(({date,courses})=>({
 date, matches:courses.flatMap(([course,nine,pairs])=>pairs.map(([a,b],i)=>{
   const start=i*16+(date==='May 10'&&course==='Door Creek'?-8:0)
   const time=(offset:number)=>offset<0?'3:52 PM':tee(offset)
   return {a,b,course,nine,first:time(start),second:time(start+8)}
 })).sort((a,b)=>a.first.localeCompare(b.first))
}))
const teams=Array.from(new Set(weeks.flatMap(w=>w.matches.flatMap(m=>[m.a,m.b])))).sort((a,b)=>a-b)
export const fixtures=weeks.map(({date,matches})=>{
 const m=matches.find(({a,b})=>a===7||b===7)!
 return [date,m.course,m.nine,m.first,m.a===7?m.b:m.a] as const
})

export default function Schedule({states}:{states:number[]}){
 const params=new URLSearchParams(location.search)
 const selected=teams.find(n=>n===Number(params.get('team')))||0
 const week=weeks.findIndex((_,i)=>i+1===Number(params.get('week')))+1
 function url(w:number,t:number){
   const q=new URLSearchParams()
   if(w) q.set('week',String(w))
   if(t) q.set('team',String(t))
   return '/schedule'+(q.size?'?'+q:'')
 }
 return <div className="league">
   <div className="filters">
    <label>Week<select value={week} onChange={e=>location.assign(url(+e.target.value,selected))}>
     <option value={0}>All weeks</option>
     {weeks.map(({date},i)=><option key={date} value={i+1}>Week {i+1} · {date}</option>)}
    </select></label>
    <label>Team<select value={selected} onChange={e=>location.assign(url(week,+e.target.value))}>
     <option value={0}>All teams</option>
     {teams.map(n=><option key={n} value={n}>Team {n}{n===7?' (mine)':''}</option>)}
    </select></label>
    <a href={url(week,selected===7?0:7)}>{selected===7?'Show all teams':'My team'}</a>
    {(week||selected)?<a href="/schedule">Reset filters</a>:null}
   </div>
   <small>Sample schedule · {teams.length} teams · {weeks.length} weeks</small>
   {weeks.map(({date,matches},i)=>{
     if(week&&i+1!==week)return null
     const canceled=states[i]===3
     const rows=matches.filter(m=>!selected||m.a===selected||m.b===selected)
     return <article key={date}>
       <h2><CalendarDays/> Week {i+1} · Monday, {date}</h2>
       {canceled&&<div role="alert">Weather cancellation · No play this week</div>}
       <div className="pair labels"><span>Matchup</span><span>Course</span><span>Tee times</span></div>
       {rows.map(({a,b,course,nine,first,second})=>{
         const mine=a===7||b===7
         const content=<><strong>Team {a} <small>vs</small> Team {b}{mine&&<em>My team</em>}</strong>
           <span>{course} · {nine} nine</span><span>{first} &amp; {second}</span></>
         return mine?<a className="pair own" key={a} href={'/?week='+(i+1)}>{content}<ChevronRight/></a>:<div key={a} className="pair">{content}</div>
       })}
     </article>
   })}
 </div>
}
