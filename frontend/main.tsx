import React, {useState} from 'react'
import {createRoot} from 'react-dom/client'
import {House, CalendarDays, Trophy, Ellipsis, MapPin, Clock3, Users, Megaphone, ChevronRight, Menu, CloudLightning} from 'lucide-react'
import './style.css'

import {Matchup,Teams,lineup} from './Matchup'
import Schedule, {fixtures,weeks} from './Schedule'
const modes = ['Playing','Sitting out','Need a substitute','Weather cancellation']
const history = [48,45,52,44,46,41,47,43]
function handicap(scores:number[]){
  const sorted = [...scores].sort((a,b)=>a-b)
  return ((sorted.slice(1,-1).reduce((a,b)=>a+b)/6-36)*.96).toFixed(2)
}
const links = ['Home','Schedule','Standings','Teams','More']
const icons = [House,CalendarDays,Trophy,Users,Ellipsis]
const ranks = [2,5,7,1,9,8,4,6,3,10,11,12]

import pages from './pages.json'
const routes:Record<string,string>=pages
function App(){
 const page=Object.keys(routes).find(name=>routes[name]===location.pathname)||'Home'
 document.title=page+' | White Tee League'
 const index=Number(new URLSearchParams(location.search).get('week'))-1
 const week=fixtures[index]?index:0
 const href=(name:string,i=week)=>routes[name]+(i?'?week='+(i+1):'')
 const states=JSON.parse(sessionStorage.getItem('wtl-modes')||'[0,0,0]')
 const [scores,save]=useState<string[]>(()=>JSON.parse(localStorage.getItem('wtl-preview-v1')||'["","",""]'))
 const [shot,simulate]=useState(45)
 const [gross,edit]=useState(scores[week])
 const [date,course,nine,time,team]=fixtures[week]
 const mode=states[week]
 const selected=weeks[week].matches.find(m=>m.a===Number(new URLSearchParams(location.search).get('match')))
 const personal=weeks[week].matches.find(m=>m.a===7)!
 const rival=lineup(personal,week,mode).find(g=>g.left.name==='Scott Lane')?.right
 const diff=(rival?.hcp??9)-9
 const strokes=diff?(diff>0?'You give ':'You receive ')+Math.abs(diff)+(Math.abs(diff)===1?' stroke':' strokes'):'Even match'
 function setMode(value:number){states[week]=value;sessionStorage.setItem('wtl-modes',JSON.stringify(states));location.assign(href('Home'))}
 const more=<a aria-label="Open menu" className="burger" href={href('More')}><Menu/></a>
 const nav=links.map((link,i)=>{
   const Icon=icons[i]
   return <a key={link} href={link==='Schedule'?'/schedule':href(link)} aria-current={page===link?'page':undefined}><Icon/>{link}</a>
 })
 const upcoming=()=>fixtures.map(([day,place,side,tee,num],i)=>
   i<=week?null:<a className="row fixture" key={day} href={'/matchup?week='+(i+1)+'&match=7'}>
    <span><CalendarDays/>{day}</span><span><MapPin/>{place} · {side}</span><span><Users/>Team {num}</span><span><Clock3/>{tee}</span><ChevronRight/>
   </a>)
 function item(label:string,Icon=ChevronRight){
   return <a className="row" key={label} href={href(label)}><Icon/>{label}<ChevronRight/></a>
 }
 const action=mode===1?'Find a sub opportunity':mode===2?'Request a substitute':mode===3?'Schedule':scores[week]?'Edit score':'Enter scores'
 return <>
 <header><div className="wrap bar">
 <a className="brand" href={href("Home")}><img src="/shield.svg" alt=""/><span><small>American Family</small>White Tee League</span></a>
 <nav>{nav}</nav><a className="avatar" aria-label="Preview settings" href={href('More')}>SC</a>{more}
 </div></header>
 <main className="wrap">
 {page==="Home"?<>
 <div className="welcome"><h1><span>Hello</span>, Scott</h1><a href={href('Schedule')}>Week {week+1}</a></div>
 {mode===3&&<div role="alert"><CloudLightning/> Weather cancellation · All play canceled for {date}.</div>}
 <div className="grid">
 <section className="match">
 <div className="course"><h2>{mode===1?'My week off':mode===3?'Match canceled':'My next match'}</h2>
 <span><MapPin/>{course}</span><span><CalendarDays/>Monday, {date}</span><span><Clock3/>{nine} nine · {time}</span></div>
 <div className="details"><h2><a href={'/matchup?week='+(week+1)+'&match=7'}>Team 7 vs Team {team} ›</a></h2>
 {mode===0?<><div>{rival?.name} · HCP {rival?.hcp} &nbsp; | &nbsp; You · HCP 9</div><strong>{strokes}</strong></>:<strong>{modes[mode]}</strong>}
 <a className="primary" href={href(action==='Edit score'?'Enter scores':action)}>{action}{!mode&&scores[week]?' · '+scores[week]:''}</a></div>
 </section>
 <aside><div className="stats">
 <a href={href('Handicap simulator')}>My handicap<b>{handicap(history)}</b></a>
 <a href={href('Standings')}>Team rank<b>3rd</b></a></div>
 <section><h2>League news</h2>{item('Opening night details',Megaphone)}{item('Substitutes needed',Users)}</section>
 </aside></div>
 {week<fixtures.length-1&&<section className="upcoming"><h2>Upcoming matches</h2>{upcoming()}</section>}
 <a className="preview" href={href('More')}>Sample data · Change preview scenario</a>
 </>:<div className="page">
 <a className="crumb" href={href('Home')}>← Dashboard</a> {page==='Matchup'&&<a className="crumb" href={href('Schedule')}> / Schedule</a>}
 <div className="welcome"><h1>{page}</h1></div>
 <section>
 {page==='Schedule'&&<Schedule states={states}/>}
 {page==='More'&&<>{item('Schedule',CalendarDays)}{item('Standings',Trophy)}{item('Teams',Users)}{item('Handicap simulator',Trophy)}{item('Substitutes needed',Users)}<h3>Preview scenario · {date}</h3>{modes.map((name,i)=><button className="row" key={name} onClick={()=>setMode(i)}>{name}{i===mode?' ✓':''}</button>)}</>}
 {page==='Handicap simulator'&&<><p>Current handicap <b>9.12</b> · Playing 9</p><p>Last eight scores<br/>{history.join(' · ')}</p>
 <label>Next round <b>{shot}</b><input type="range" min="27" max="90" value={shot} onChange={e=>simulate(+e.target.value)}/></label>
 <h3 aria-live="polite">Projected handicap {handicap([...history.slice(1),shot])}</h3>
 <p>48 drops out. We remove the best and worst of the next eight, then apply 96% to the average over 36.</p></>}
 {page==='Standings'&&<table><thead><tr><th>Rank</th><th>Team</th><th>Points</th></tr></thead><tbody>{ranks.map((num,i)=><tr key={num} className={num===7?'mine':''}><td>{i+1}</td><td>Team {num}{num===7?' · You':''}</td><td>{[54,51,48,45,41,39,35,32,29,26,24,21][i]}</td></tr>)}</tbody></table>}
 {page==='Teams'&&<Teams w={week} mode={mode}/>}
 {page==='Matchup'&&<Matchup m={selected!} w={week} date={date} mode={mode}/>}
 {page==='Enter scores'&&<form onSubmit={e=>{e.preventDefault();const list=scores.map((v,i)=>i===week?gross:v);localStorage.setItem('wtl-preview-v1',JSON.stringify(list));save(list);location.assign(href("Home"))}}>
 <p>{course} · {date}</p><label>Your nine-hole gross score<input required type="number" inputMode="numeric" min="9" max="90" value={gross} onChange={e=>edit(e.target.value)}/></label>
 <p>{+gross>=9&&+gross<=90?'Net score '+(+gross-9):'Enter 9 to 90 strokes'}</p><button className="primary">Save on this device</button></form>}
 {page==='Opening night details'&&<p>Meet at the Door Creek clubhouse 20 minutes before your May 10 tee time. Bring your team roster.</p>}
 {['Substitutes needed','Find a sub opportunity'].includes(page)&&<><p>Team 2 needs a golfer at {course} on {date} at {time}.</p>{mode===1?<a className="primary" href={href('Interest noted')}>Preview volunteering</a>:<p>Only available golfers can volunteer.</p>}</>}
 {page==='Interest noted'&&<p>You would be listed as available for Team 2. No assignment was made.</p>}
 {page==='Request a substitute'&&<><p>Request coverage for Team 7 at {course} on {date}, {time}. Players from Team {team} and golfers already playing are excluded.</p><a className="primary" href={href('Request preview')}>Preview email</a></>}
 {page==='Request preview'&&<p>Can you play for Scott on Team 7 against Team {team}? Meet at {course}, {nine} nine, {date} at {time}.</p>}
 <footer>Demo only · No emails or official results are sent.</footer>
 </section></div>}
 </main></>
}
createRoot(document.getElementById('root')!).render(<App/>)



