import React, {useState,useRef} from 'react'
import {createRoot} from 'react-dom/client'
import {House, CalendarDays, Trophy, Ellipsis, MapPin, Clock3, Users, Megaphone, ChevronRight, Menu, X, CloudLightning} from 'lucide-react'
import './style.css'

const fixtures = [
  ['May 10','Door Creek','Front','4:08 PM',4],
  ['May 17','Meadows','Back','4:24 PM',8],
  ['May 24','Door Creek','Back','4:16 PM',3]
] as const
const modes = ['Playing','Sitting out','Need a substitute','Weather cancellation']
const history = [48,45,52,44,46,41,47,43]
function handicap(scores:number[]){
  const sorted = [...scores].sort((a,b)=>a-b)
  return ((sorted.slice(1,-1).reduce((a,b)=>a+b)/6-36)*.96).toFixed(2)
}
const links = ['Home','Schedule','Standings','Teams','More']
const icons = [House,CalendarDays,Trophy,Users,Ellipsis]
const ranks = [2,5,7,1,9,8,4,6,3,10]

function App(){
 const [page,change]=useState('')
 const dialog=useRef<HTMLDialogElement>(null)
 const [week,pick]=useState(0)
 const [states,setStates]=useState([0,0,0])
 const [scores,save]=useState<string[]>(()=>JSON.parse(localStorage.getItem('wtl-preview-v1')||'["","",""]'))
 const [shot,simulate]=useState(45)
 const [gross,edit]=useState('')
 const [date,course,nine,time,team]=fixtures[week]
 const mode=states[week]
 const opponent=['Alex','Sam','Taylor'][week]
 const strokes=['You give 2 strokes','You receive 1 stroke','Even match'][week]
 function open(title=''){
   if(!title){dialog.current?.close();window.scrollTo(0,0);return}
   change(title)
   if(title==='Enter scores') edit(scores[week])
   dialog.current?.showModal()
   if(dialog.current) dialog.current.scrollTop=0
 }
 function setMode(value:number){
   setStates(states.map((x,i)=>i===week?value:x))
   open()
 }
 const more=<button aria-label="Open menu" className="burger" onClick={()=>open('More')}><Menu/></button>
 const nav=links.map((link,i)=>{
   const Icon=icons[i]
   return <button key={link} onClick={()=>open(i?link:'')}><Icon/>{link}</button>
 })
 const schedule=(all:boolean)=>fixtures.map(([day,place,side,tee,num],i)=>
   !all && i<=week?null:<button className="row fixture" key={day} onClick={()=>{pick(i);open()}}>
    <span><CalendarDays/>{day}</span><span><MapPin/>{place} · {side}</span><span><Users/>Team {num}</span><span><Clock3/>{tee}</span><ChevronRight/>
   </button>)
 function item(label:string,Icon=ChevronRight){
   return <button className="row" key={label} onClick={()=>open(label)}><Icon/>{label}<ChevronRight/></button>
 }
 const action=mode===1?'Find a sub opportunity':mode===2?'Request a substitute':mode===3?'Schedule':scores[week]?'Edit score':'Enter scores'
 return <>
 <header><div className="wrap bar">
 <button className="brand" onClick={()=>open()}><img src="/shield.svg" alt=""/><span><small>American Family</small>White Tee League</span></button>
 <nav>{nav}</nav><button className="avatar" aria-label="Preview settings" onClick={()=>open('More')}>SC</button>{more}
 </div></header>
 <main className="wrap">
 <div className="welcome"><h1><span>Hello</span>, Scott</h1><button onClick={()=>open('Schedule')}>Week {week+1}</button></div>
 {mode===3&&<div role="alert"><CloudLightning/> Weather cancellation · All play canceled for {date}.</div>}
 <div className="grid">
 <section className="match">
 <div className="course"><h2>{mode===1?'My week off':mode===3?'Match canceled':'My next match'}</h2>
 <span><MapPin/>{course}</span><span><CalendarDays/>Monday, {date}</span><span><Clock3/>{nine} nine · {time}</span></div>
 <div className="details"><h2>Team 7 vs Team {team}</h2>
 {mode===0?<><div>{opponent} · HCP {[11,8,9][week]} &nbsp; | &nbsp; You · HCP 9</div><strong>{strokes}</strong></>:<strong>{modes[mode]}</strong>}
 <button className="primary" onClick={()=>open(action==='Edit score'?'Enter scores':action)}>{action}{!mode&&scores[week]?' · '+scores[week]:''}</button></div>
 </section>
 <aside><div className="stats">
 <button onClick={()=>open('Handicap simulator')}>My handicap<b>{handicap(history)}</b></button>
 <button onClick={()=>open('Standings')}>Team rank<b>3rd</b></button></div>
 <section><h2>League news</h2>{item('Opening night details',Megaphone)}{item('Substitutes needed',Users)}</section>
 </aside></div>
 {week<2&&<section className="upcoming"><h2>Upcoming matches</h2>{schedule(false)}</section>}
 <button className="preview" onClick={()=>open('More')}>Sample data · Change preview scenario</button>
 </main>
 <dialog ref={dialog} aria-labelledby="title" onClose={()=>change('')}>
 <div className="bar"><h2 id="title">{page}</h2><button aria-label="Close" onClick={()=>dialog.current?.close()}><X/></button></div>
 {page==='Schedule'&&<><p>Select a week to preview its matchup.</p>{schedule(true)}</>}
 {page==='More'&&<>{item('Teams',Users)}{item('Handicap simulator',Trophy)}<h3>Preview scenario · {date}</h3>{modes.map((name,i)=><button className="row" key={name} onClick={()=>setMode(i)}>{name}{i===mode?' ✓':''}</button>)}</>}
 {page==='Handicap simulator'&&<><p>Current handicap <b>9.12</b> · Playing 9</p><p>Last eight scores<br/>{history.join(' · ')}</p>
 <label>Next round <b>{shot}</b><input type="range" min="27" max="90" value={shot} onChange={e=>simulate(+e.target.value)}/></label>
 <h3 aria-live="polite">Projected handicap {handicap([...history.slice(1),shot])}</h3>
 <p>48 drops out. We remove the best and worst of the next eight, then apply 96% to the average over 36.</p></>}
 {page==='Standings'&&ranks.map((num,i)=><div className="row" key={num}>{i+1}. Team {num}{num===7?' · You':''}<b>{[54,51,48,45,41,39,35,32,29,26][i]} pts</b></div>)}
 {page==='Teams'&&<><p>Team 7 · Sample rotation</p>{['Scott','Jordan','Pat','Lee','Morgan'].map((name,i)=><div className="row" key={name}>{name}<b>{i===(mode===1?0:4)?'Off':'Playing'}</b></div>)}</>}
 {page==='Enter scores'&&<form onSubmit={e=>{e.preventDefault();const list=scores.map((v,i)=>i===week?gross:v);localStorage.setItem('wtl-preview-v1',JSON.stringify(list));save(list);open()}}>
 <p>{course} · {date}</p><label>Your nine-hole gross score<input required type="number" inputMode="numeric" min="9" max="90" value={gross} onChange={e=>edit(e.target.value)}/></label>
 <p>{+gross>=9&&+gross<=90?'Net score '+(+gross-9):'Enter 9 to 90 strokes'}</p><button className="primary">Save on this device</button></form>}
 {page==='Opening night details'&&<p>Meet at the Door Creek clubhouse 20 minutes before your May 10 tee time. Bring your team roster.</p>}
 {['Substitutes needed','Find a sub opportunity'].includes(page)&&<><p>Team 2 needs a golfer at {course} on {date} at {time}.</p>{mode===1?<button className="primary" onClick={()=>open('Interest noted')}>Preview volunteering</button>:<p>Only available golfers can volunteer.</p>}</>}
 {page==='Interest noted'&&<p>You would be listed as available for Team 2. No assignment was made.</p>}
 {page==='Request a substitute'&&<><p>Request coverage for Team 7 at {course} on {date}, {time}. Players from Team {team} and golfers already playing are excluded.</p><button className="primary" onClick={()=>open('Request preview')}>Preview email</button></>}
 {page==='Request preview'&&<p>Can you play for Scott on Team 7 against Team {team}? Meet at {course}, {nine} nine, {date} at {time}.</p>}
 <footer>Demo only · No emails or official results are sent.</footer>
 </dialog></>
}
createRoot(document.getElementById('root')!).render(<App/>)
