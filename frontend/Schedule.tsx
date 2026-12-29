import {teamName} from './league'
import React from 'react'
import {CalendarDays, ChevronRight} from 'lucide-react'
import './schedule.css'

import {weeks,league} from './league'
export {weeks} from './league'
const teams=Array.from(new Set(weeks.flatMap(w=>w.matches.flatMap(m=>[m.a,m.b])))).sort((a,b)=>a-b)
export default function Schedule({states,myTeam}:{states:number[],myTeam?:number|null}){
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
     {teams.map(n=><option key={n} value={n}>{teamName(n)}{n===myTeam?' (mine)':''}</option>)}
    </select></label>
    {myTeam&&<a href={url(week,selected===myTeam?0:myTeam)}>{selected===myTeam?'Show all teams':'My team'}</a>}
    <a href={'/lineups?team='+(selected||myTeam||1)}>Team lineups →</a>
    {(week||selected)?<a href="/schedule">Reset filters</a>:null}
   </div>
   <small>{league.title} · {teams.length} teams · {weeks.length} weeks</small>
   {weeks.map(({date,matches},i)=>{
     if(week&&i+1!==week)return null
     const canceled=states[i]===3
     const rows=matches.filter(m=>!selected||m.a===selected||m.b===selected)
     return <article key={date}>
       <h2><CalendarDays/> Week {i+1} · {weeks[i].day}, {date}{weeks[i].final?' · Final':''}</h2>
       {!canceled&&!!(selected||myTeam)&&<a className="row" href={'/lineups?team='+(selected||myTeam)}>{teamName(selected||myTeam)} off · {weeks[i].off[(selected||myTeam!)-1]} →</a>}
       {canceled&&<div role="alert">Weather cancellation · No play this week</div>}
       <div className="pair labels"><span>Matchup</span><span>Course</span><span>Tee times</span></div>
       {rows.map(({a,b,course,nine,first,second})=>{
         const mine=a===myTeam||b===myTeam
         const content=<><strong>{teamName(a)} <small>vs</small> {teamName(b)}{mine&&<em>My team</em>}</strong>
           <span>{course} · {nine} nine</span><span>{first} &amp; {second}</span></>
         return <a className={mine?'pair own':'pair'} key={a} href={'/matchup?week='+(i+1)+'&match='+a}>{content}<ChevronRight/></a>
       })}
     </article>
   })}
 </div>
}


