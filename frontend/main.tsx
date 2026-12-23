import {Management} from './Management'
import {Dashboard,ranks} from './Dashboard'
import {Weekly} from './Weekly'
import {Account,useMe} from './Account'
import React, {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {ChartColumn, House, CalendarDays, Trophy, Ellipsis, MapPin, Clock3, Users, Megaphone, ChevronRight, Menu, CloudLightning} from 'lucide-react'
import './style.css'
import Scores from './Scores'
import {useGame,playing} from './Shared'

import {Matchup,Teams,lineup} from './Matchup'
import Schedule, {fixtures,weeks} from './Schedule'

const history = [48,45,52,44,46,41,47,43]
function handicap(scores:number[]){
  const sorted = [...scores].sort((a,b)=>a-b)
  return ((sorted.slice(1,-1).reduce((a,b)=>a+b)/6-36)*.96).toFixed(2)
}
const links = ['Home','Schedule','Results','Standings','More']
const icons = [House,CalendarDays,ChartColumn,Trophy,Ellipsis]


import pages from './pages.json'
const routes:Record<string,string>=pages
function App(){
 const me=useMe()
 const page=Object.keys(routes).find(name=>routes[name]===location.pathname)||'Home'
 document.title=page+' | White Tee League'
 const index=Number(new URLSearchParams(location.search).get('week'))-1
 const week=fixtures[index]?index:0
 const href=(name:string,i=week)=>routes[name]+(i?'?week='+(i+1):'')
 const states=[0,0,0]

 const [shot,simulate]=useState(45)

 const {date}=weeks[week]
 const mode=states[week]
 const selected=weeks[week].matches.find(m=>m.a===Number(new URLSearchParams(location.search).get('match')))
 const personal=weeks[week].matches.find(m=>m.a===me?.team||m.b===me?.team)
 const more=<a aria-label="Open menu" className="burger" href={href('More')}><Menu/></a>
 const nav=links.map((link,i)=>{
   const Icon=icons[i]
   return <a key={link} href={link==='Schedule'?'/schedule':href(link)} aria-current={page===link?'page':undefined}><Icon/>{link}</a>
 })
 function item(label:string,Icon=ChevronRight){
   return <a className="row" key={label} href={href(label)}><Icon/>{label}<ChevronRight/></a>
 }

 return <>
 <header><div className="wrap bar">
 <a className="brand" href={href("Home")}><img src="/shield.svg" alt=""/><span><small>American Family</small>White Tee League</span></a>
 <nav>{nav}</nav><a className="signLink" href={me?"/account":"/login"}>{me?"Account":"Sign in"}</a>{more}
 </div></header>
 <main className="wrap">
 {page==="Home"?<Dashboard me={me} w={week}/>:<div className="page">
 <a className="crumb" href={href('Home')}>← Dashboard</a> {page==='Matchup'&&<a className="crumb" href={href('Schedule')}> / Schedule</a>}
 <div className="welcome"><h1>{page}</h1></div>
 <section>
 {page==='Schedule'&&<Schedule states={states} myTeam={me?.team}/>}
 {page==='Manage'&&<Management me={me}/>}
 {page==='More'&&<>{me&&me.role!=='Member'&&item('Manage',Users)}{item(me?'My account':'Sign in',Users)}{!me&&item('Register',Users)}{item('Results',ChartColumn)}{item('Schedule',CalendarDays)}{item('Standings',Trophy)}{item('Teams',Users)}{item('Handicap simulator',Trophy)}{item('Substitutes needed',Users)}{item('Request a substitute',Users)}</>}
 {page==='Handicap simulator'&&<><p>Example history · Handicap <b>9.12</b> · Playing 9</p><p>Sample scores<br/>{history.join(' · ')}</p>
 <label>Next round <b>{shot}</b><input type="range" min="27" max="90" value={shot} onChange={e=>simulate(+e.target.value)}/></label>
 <h3 aria-live="polite">Projected handicap {handicap([...history.slice(1),shot])}</h3>
 <p>48 drops out. We remove the best and worst of the next eight, then apply 96% to the average over 36.</p></>}
 {page==='Standings'&&<table><thead><tr><th>Rank</th><th>Team</th><th>Points</th></tr></thead><tbody>{ranks.map((num,i)=><tr key={num} className={num===me?.team?'mine':''}><td>{i+1}</td><td>Team {num}{num===me?.team?' · You':''}</td><td>{[54,51,48,45,41,39,35,32,29,26,24,21][i]}</td></tr>)}</tbody></table>}
 {page==='Teams'&&<Teams w={week} mode={mode}/>}
 {page==='Matchup'&&<Matchup m={selected!} w={week} date={date} mode={mode}/>}
 {page==='Enter scores'&&<Scores m={new URLSearchParams(location.search).has('match')?selected:personal} w={week} mode={mode} date={date}/>}
 {page==='Opening night details'&&<p>Meet at the Door Creek clubhouse 20 minutes before your May 10 tee time. Bring your team roster.</p>}
 {['Register','Sign in','Reset password','My account'].includes(page)&&<Account me={me} page={page}/>}
 {['Results','Substitutes needed','Find a sub opportunity','Request a substitute','Request preview','Interest noted'].includes(page)&&<Weekly page={page} w={week}/>}
 <footer>Demo only · No emails or official results are sent.</footer>
 </section></div>}
 </main></>
}
createRoot(document.getElementById('root')!).render(<App/>)






