import {Lineups} from './Lineups'
import {Office} from './Office'
import {Reports,Standings} from './Reports'
import {Dashboard} from './Dashboard'
import {league} from './league'
import {Weekly} from './Weekly'
import {Account,useMe} from './Account'
import React, {lazy} from 'react'
import {createRoot} from 'react-dom/client'
import {ChartColumn, TrendingUp, House, CalendarDays, Trophy, Ellipsis, MapPin, Clock3, Users, Megaphone, ChevronRight, Menu, CloudLightning} from 'lucide-react'
import './style.css'
import Scores from './Scores'
import {useGame,playing} from './Shared'

import {Matchup,Teams,lineup} from './Matchup'
import Schedule, {weeks} from './Schedule'

const Stats=lazy(()=>import('./Stats').then(m=>({default:m.Stats})))
const links = ['Home','Schedule','Results','Standings','Stats','More']
const icons = [House,CalendarDays,ChartColumn,Trophy,TrendingUp,Ellipsis]


import pages from './pages.json'
const routes:Record<string,string>=pages
function App(){
 const me=useMe()
 const page=Object.keys(routes).find(name=>routes[name]===location.pathname)||'Home'
 document.title=page+' | White Tee League'
 const index=Number(new URLSearchParams(location.search).get('week'))-1
 const week=weeks[index]?index:page==='Home'?Math.max(0,weeks.findIndex(w=>!w.final&&!w.cancelled)):0
 const href=(name:string,i=week)=>routes[name]+(i?'?week='+(i+1):'')
 const states=weeks.map(w=>w.cancelled?3:0)
 const {date}=weeks[week]
 const mode=states[week]
 const selected=weeks[week].matches.find(m=>m.a===Number(new URLSearchParams(location.search).get('match')))
 const personal=weeks[week].matches.find(m=>m.a===me?.team||m.b===me?.team)
 const more=<a aria-label="Open menu" className="burger" href={href('More')}><Menu/></a>
 const stats=location.pathname.startsWith('/stats')
 const access=['Register','Sign in','Reset password'].includes(page)
 const nav=links.map((link,i)=>{
   const Icon=icons[i]
   return <a key={link} href={link==='Schedule'?'/schedule':href(link)} aria-current={page===link||stats&&link==='Stats'?'page':undefined}><Icon/>{link}</a>
 })
 function item(label:string,Icon=ChevronRight){
   return <a className="row" key={label} href={href(label)}><Icon/>{label}<ChevronRight/></a>
 }

 return <>
 <header><div className="wrap bar">
 <a className="brand" href={href("Home")}><img src="/shield.svg" alt=""/><span><small>American Family</small>White Tee League</span></a>
 {!access&&<><nav>{nav}</nav><a className="signLink" href={me?"/account":"/login"}>{me?"Account":"Sign in"}</a>{more}</>}
 </div></header>
 <main className="wrap">
  {(page==="Home"||page==="Opening night details")&&league.notices.map((n,i)=><section key={i}><h2>{n.urgent?"Important · ":""}{n.title}</h2><p>{n.message}</p></section>)}
 {stats?<React.Suspense fallback={<p>Loading stats…</p>}><Stats me={me}/></React.Suspense>:page==="Home"?<Dashboard me={me} w={week}/>:<div className="page">
 {!access&&<a className="crumb" href={href('Home')}>← Dashboard</a>} {page==='Matchup'&&<a className="crumb" href={href('Schedule')}> / Schedule</a>}
 <div className="welcome"><h1>{page==='Opening night details'?'Announcements':page}</h1></div>
 <section>
 {page==='Schedule'&&<Schedule states={states} myTeam={me?.team}/>}
 {page==='Team lineups'&&<Lineups me={me}/>}
 {page==='Manage'&&<Office me={me}/>}
 {page==='More'&&<>{me&&me.role!=='Member'&&item('Manage',Users)}{item(me?'My account':'Sign in',Users)}{!me&&item('Register',Users)}{item('Stats',ChartColumn)}{item('History',ChartColumn)}{item('Results',ChartColumn)}{item('Schedule',CalendarDays)}{item('Standings',Trophy)}{item('Teams',Users)}{item('Team lineups',Users)}{item('Handicap simulator',Trophy)}{item('Substitutes needed',Users)}{item('Request a substitute',Users)}</>}
 {page==='Handicap simulator'&&<Reports simulator/>}
 {page==='Standings'&&<Standings team={me?.team}/>}
 {page==='History'&&<Reports/>}
 {page==='Teams'&&<Teams w={week} mode={mode}/>}
 {page==='Matchup'&&<Matchup m={selected!} w={week} date={date} mode={mode}/>}
 {page==='Enter scores'&&<Scores m={new URLSearchParams(location.search).has('match')?selected:personal} w={week} mode={mode} date={date}/>}
 {page==='Opening night details'&&<p>{league.title} · Check the schedule for your course and tee time.</p>}
 {['Register','Sign in','Reset password','My account'].includes(page)&&<Account me={me} page={page}/>}
 {['Results','Substitutes needed','Find a sub opportunity','Request a substitute','Request preview','Interest noted'].includes(page)&&<Weekly page={page} w={week}/>}
 <footer>{league.title}</footer>
 </section></div>}
 </main></>
}
createRoot(document.getElementById('root')!).render(<App/>)






