import {teamName} from './league'
import React,{useState} from 'react'
import {league} from './league'
import {send} from './Shared'
import {Management} from './Management'
import {Gate} from './Account'
import {CalendarDays,Users,Flag,Trophy,ClipboardList,Mail,Settings,History,LayoutDashboard,BookOpen,Contact,Radio,Shield,ArrowRight} from 'lucide-react'
import './office.css'

const panels=['Overview','Seasons','Golfers','Courses','Teams','Schedule','Rules','Scoring','Championship','Announcements','Email','Import','Users','Rotation','Activity']
const icons=[LayoutDashboard,CalendarDays,Contact,Flag,Users,CalendarDays,Settings,ClipboardList,Trophy,Radio,Mail,BookOpen,Shield,Users,History]
const params=new URLSearchParams(location.search)
const link=(page,key='')=>'/admin?view='+page+(key?'&season='+key:'')
const values=form=>Object.fromEntries(new FormData(form))
const fresh=()=>({name:'',full:0,approved:false})
const emptyTeam=()=>Array.from({length:5},fresh)
const clone=structuredClone
function confirmAction(message){return window.confirm(message)}
const monthDay=(s,y)=>String(y)+s.slice(4)
function csv(text){
 const data:string[][]=[]
 let row:string[]=[],field='',quoted=false
 const input=text.trim()+'\n'
 for(let i=0;i<input.length;i++){
  const c=input[i]
  if(c==='"'){if(quoted&&input[i+1]==='"'){field+='"';i++}else quoted=!quoted}
  else if(!quoted&&(c===','||c==='\n')){row.push(field.trim());field='';if(c==='\n'){data.push(row);row=[]}}
  else field+=c
 }
 if(quoted||data.length<2)throw Error('Include headers and at least one complete CSV row.')
 const keys=data.shift()!.map(k=>k.toLowerCase())
 return data.filter(row=>row.some(Boolean)).map(row=>Object.fromEntries(keys.map((k,i)=>[k,row[i]||''])))
}
function tee(minutes:number){return (Math.floor(minutes/60)%12||12)+':'+String(minutes%60).padStart(2,'0')+(minutes>=720?' PM':' AM')}
function course(){
 return {rank:Array.from({length:18},(_,i)=>i+1),par:Array(18).fill(4),yards:Array(18).fill(0),source:''}
}
function openFile(event,done,fail){
 const file=event.target.files?.[0]
 if(file)file.text().then(text=>done(csv(text))).catch(e=>fail(e.message))
}

export function Office({me}){
 const [data,set]=useState<any>()
 const [msg,note]=useState('')
 React.useEffect(()=>{
 if(me?.role==='Admin')fetch('/api/office').then(r=>{if(!r.ok)throw Error();return r.json()}).then(set).catch(()=>note('Cannot load administration. Sign in and retry.'))
 },[me])
 if(me===undefined)return <p>Loading…</p>
 if(!me)return <Gate/>
 if(me.role!=='Admin')return <Management me={me}/>
 if(!data)return <p>{msg||'Loading league…'}</p>
 return <Workspace data={data} me={me}/>
}
function Workspace({data,me}){
 const page=panels.find(p=>p===params.get('view'))||'Overview'
 const record=data.seasons.find(s=>s.key===params.get('season'))||data.seasons.find(s=>s.status==='Published')
 const [d,set]=useState<any>(()=>clone(record.definition))
 const [busy,wait]=useState(false)
 const [msg,note]=useState('')
 const [dirty,flag]=useState(false)
 const [q,search]=useState('')
 const [courseName,pickCourse]=useState(Object.keys(d.cards)[0])
 const [team,pick]=useState(0)
 const [week,select]=useState(0)
 const [rows,upload]=useState<any[]>([])
 const [validated,check]=useState(false)
 const [finalists,qualify]=useState<number[]>(league.standings.slice(0,4).map(r=>r.team))
 const [coin,flip]=useState(0)
 const status=record.status
 const archive=status==='Archived'
 const live=status==='Published'
 const wizard=['Seasons','Courses','Teams','Schedule','Rules']
 React.useEffect(()=>{
 const guard=e=>{e.preventDefault();e.returnValue=true}
 if(dirty)window.addEventListener('beforeunload',guard)
 return ()=>window.removeEventListener('beforeunload',guard)
 },[dirty])
 function modify(fn){
   const updated=clone(d);fn(updated);set(updated);flag(true);note('')
 }
 async function perform(action,body={},after?:(out:any)=>void){
  wait(true);note('')
  try{
   const out=await send('/api/office/'+action,body)
   if(after)after(out)
   else{sessionStorage.setItem('officeMessage',out.message);location.reload()}
  }catch(e){note((e as Error).message)}
  finally{wait(false)}
 }
 const [flash]=useState(()=>{const m=sessionStorage.getItem('officeMessage');sessionStorage.removeItem('officeMessage');return m})
 function go(name,key=record.key){location.assign(link(name,key))}
 function save(publish=false,next=page){
  if(publish&&!confirmAction('Publish '+d.title+'? The current season becomes read only. Officer access will be reassigned from the new roster and unsent mail discarded.'))return
  perform('season',{definition:d,key:record.key,revision:record.revision,publish},out=>{
   flag(false);sessionStorage.setItem('officeMessage',out.message)
   setTimeout(()=>go(next),60)
  })
 }
 const courseList=Object.keys(d.cards)
 const card=d.cards[courseName]
 const players=data.golfers.filter(p=>!p.retired)
 const view=wizard.includes(page)
 const w=d.weeks[week]
 const nav=panels.map((p,i)=>{
  const Icon=icons[i]
  return <a key={p} aria-current={p===page?'page':undefined} href={link(p,wizard.includes(p)?record.key:'')}><Icon size={18}/>{p}</a>
 })
 const marks=[['Golfers',data.golfers.length],['Teams',league.teams.length],['Weeks',league.weeks.length],['Finalized',Object.keys(data.finals).length]]
 return <div className="office">
 <aside>{nav}</aside>
 <div className="desk">
 <select className="jump" aria-label="Administration section" value={page} onChange={e=>go(e.target.value)}>{panels.map(p=><option key={p}>{p}</option>)}</select>
 <div className="deskTitle"><h2>{page}</h2><span>{view?status:league.title}</span></div>
 {(msg||flash)&&<div className="message" role="status">{msg||flash}</div>}
 {page==='Overview'&&<>
 <div className="overview">{marks.map(([label,value])=><div key={label}>{label}<strong>{value}</strong></div>)}</div>
 <h3>Published season</h3>
 <div className="seasonCover"><b>{league.title}</b><p>{league.weeks[0].iso} – {league.weeks.at(-1).iso}</p><a href={link('Seasons')}>Manage season →</a></div>
 <h3>League operations</h3>
 <a className="row" href="/lineups">Weekly lineups &amp; subs<ArrowRight/></a>
 {['Scoring','Schedule','Announcements','Users','Import'].map(p=><a className="row" key={p} href={link(p)}>{p}<ArrowRight/></a>)}
 <a className="row" href="/history">Statistics and printable reports<ArrowRight/></a>
 </>}
 {['Users','Rotation','Activity'].includes(page)&&<Management me={me} initial={page==='Rotation'?'Teams':page}/>}
 {page==='Golfers'&&<>
 <p>Permanent golfer directory · {players.length} active</p>
 <input type="search" placeholder="Find golfer" aria-label="Find golfer" onChange={e=>search(e.target.value)}/>
 {[{name:'',estimate:'',email:''},...data.golfers.filter(p=>p.name.toLowerCase().includes(q.toLowerCase()))].map(p=><details key={p.id||0}>
 <summary>{(p.name||'+ Add golfer')+(p.use_forward?' · Forward tees':'')} {p.retired?' · Retired':p.id?' · HCP '+p.estimate:''}</summary>
 <form onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);perform('golfer',{...v,id:p.id,retired:!!v.retired})}}>
 <label>Unique roster name<input required readOnly={!!p.id} name="name" defaultValue={p.name}/></label>
 <label>Estimated handicap for placement<input name="estimate" type="number" step="any" required defaultValue={p.estimate}/></label>
 <label>Tees<select name="tees" defaultValue={p.use_forward?'forward':p.forward_eligible?'eligible':'white'}>
 <option value="white">White tees</option><option value="eligible">Over 60 · Eligible, playing white</option><option value="forward">Over 60 · Playing forward</option></select></label>
 <small>Confirm the golfer is over 60 before enabling forward tees. This applies to unfinalized rounds.</small>
 <label>Email for opted-in notices<input type="email" name="email" defaultValue={p.email}/></label>
 <label>Private notes<textarea name="notes" defaultValue={p.notes}/></label>
 <label><input type="checkbox" name="retired" defaultChecked={p.retired}/> Retired</label>
 <button disabled={busy}>Save golfer</button></form></details>)}
 </>}
 {view&&<>
 <label>Season<select value={record.key} onChange={e=>go(page,e.target.value)}>{data.seasons.map(s=><option key={s.key} value={s.key}>{s.definition.title} · {s.status}</option>)}</select></label>
 <div className="steps">{wizard.map(p=><a key={p} className={p===page?'chosen':''} href={link(p,record.key)}>{p}</a>)}</div>
 {page==='Seasons'&&<>
 <details><summary>+ Start a season or copy {record.definition.title}</summary>
 <form onSubmit={e=>{
 e.preventDefault()
 const v=values(e.currentTarget),year=Number(v.year)
 const draft=clone(record.definition)
 draft.title=v.title;draft.year=year
 draft.breaks=draft.breaks.map(x=>monthDay(x,year))
 if(v.method==='new'){draft.teams=Array.from({length:Number(v.count)},emptyTeam);draft.weeks=[];draft.captains={};draft.breaks=[]}
 else draft.weeks.forEach(w=>{w.date=monthDay(w.date,year);w.cancelled=false})
 perform('season',{definition:draft},out=>go('Seasons',out.key))
 }}>
 <label>New season name<input name="title" required defaultValue={(d.year+1)+' White Tee League'}/></label>
 <div className="split"><label>Year<input name="year" type="number" required defaultValue={d.year+1}/></label>
 <label>Teams if starting fresh<input name="count" type="number" min="2" max="40" step="2" defaultValue={12}/></label></div>
 <label>Starting point<select name="method"><option value="copy">Copy teams, courses, rules and calendar</option><option value="new">Empty rosters and schedule</option></select></label>
 <p>Dates keep the same month and day. Check weekdays before publishing. Scores and substitutions stay in the prior season.</p>
 <button disabled={busy}>Create draft</button></form></details>
 </>}
 <fieldset disabled={archive||busy}>
 {page==='Seasons'&&<>
 <label>Season name<input value={d.title} onChange={e=>modify(x=>x.title=e.target.value)}/></label>
 <p>{d.year} · {d.teams.length} teams · {d.weeks.length} weeks · {courseList.length} courses</p>
 <h3>Holiday breaks</h3>
 {d.breaks.map((day,i)=><div className="split" key={i}><input type="date" value={day} onChange={e=>modify(x=>x.breaks[i]=e.target.value)}/><button onClick={()=>modify(x=>x.breaks.splice(i,1))}>Remove break</button></div>)}
 <button onClick={()=>modify(x=>x.breaks.push(d.year+'-07-04'))}>Add break</button>
 {live&&<p>Played schedules, rules and scorecards stay locked for history. Copy to a draft for next season.</p>}
 </>}
 {page==='Courses'&&<>
 <label>Course<select value={courseName} onChange={e=>pickCourse(e.target.value)}>{courseList.map(n=><option key={n}>{n}</option>)}</select></label>
 <form className="split" onSubmit={e=>{e.preventDefault();const n=String(values(e.currentTarget).name).trim();if(!n||n in d.cards)return note('Enter a unique name.');modify(x=>x.cards[n]=course());pickCourse(n);e.currentTarget.reset()}}>
 <input placeholder="New course name" aria-label="New course name" name="name" required/><button>Add course</button></form>
 {card&&<>
 <label>White tee scorecard source<input value={card.source} placeholder="https://" onChange={e=>modify(x=>x.cards[courseName].source=e.target.value)}/></label>
 <p>White tees · Front par {card.par.slice(0,9).reduce((a,b)=>a+b)} · Back par {card.par.slice(9).reduce((a,b)=>a+b)}</p>
 <div className="holeEdit"><b>Hole</b><b>Par</b><b>Yards</b><b>HCP</b></div>
 {card.rank.map((_,i)=><div key={i} className="holeEdit"><b>{i+1}</b>{['par','yards','rank'].map(k=><input key={k} aria-label={k+' hole '+(i+1)} type="number" value={card[k][i]||''} onChange={e=>modify(x=>x.cards[courseName][k][i]=Number(e.target.value))}/>)}</div>)}
 {courseList.length>1&&<button onClick={()=>{if(d.weeks.some(w=>w.matches.some(m=>m.course===courseName)))return note('Remove this course from the schedule first.');modify(x=>delete x.cards[courseName]);pickCourse(courseList.find(n=>n!==courseName)!)}}>Remove from season</button>}
 </>}
 </>}
 {page==='Teams'&&<>
 <p>{d.teams.flat().filter(p=>p.name).length} of {d.teams.length*5} roster spots assigned. Set each golfer’s starting handicap. Check approval only after league review.</p>
 <label>Team<select value={team} onChange={e=>pick(+e.target.value)}>{d.teams.map((r,i)=><option key={i} value={i}>{teamName(i+1,d.captains)}{d.captains[i+1]?' (#'+(i+1)+')':''} · {r.filter(p=>p.name).length}/5</option>)}</select></label>
 {d.teams[team].map((p,i)=><div className="flight" key={i}><div className="split">
 <label>Flight {'ABCDE'[i]}<select value={p.name} onChange={e=>modify(x=>{
 const n=e.target.value
 if(x.captains[team+1]===p.name)delete x.captains[team+1]
 x.teams[team][i]={name:n,full:Number(players.find(a=>a.name===n)?.estimate||0),approved:false}
 })}><option value="">Undrafted</option>{players.map(a=><option key={a.id} disabled={p.name!==a.name&&d.teams.some(t=>t.some(y=>y.name===a.name))}>{a.name}</option>)}</select></label>
 <label>Starting HCP<input type="number" step="any" value={p.full??''} onChange={e=>modify(x=>{x.teams[team][i].full=e.target.value===''?null:+e.target.value;x.teams[team][i].approved=false})}/></label></div>
 <label><input type="checkbox" checked={!!p.approved} onChange={e=>modify(x=>x.teams[team][i].approved=e.target.checked)}/> League-approved provisional handicap</label></div>)}
 <label>Captain<select value={d.captains[team+1]||''} onChange={e=>modify(x=>x.captains[team+1]=e.target.value)}><option value="">Not assigned</option>{d.teams[team].filter(p=>p.name).map(p=><option key={p.name}>{p.name}</option>)}</select></label>
 <p>Team names use the captain’s last name. Teams without a captain keep their number. Link accounts under Users. Publishing reassigns team officers. Captains can choose a vice captain.</p>
 </>}
 {page==='Schedule'&&<>
 <p>Enter one row per team matchup. Use the original team numbers for CSV imports. A team plays once each week.</p>
 <label>Replace calendar from CSV<input type="file" accept=".csv" onChange={e=>openFile(e,rows=>{
 const byDate={}
 rows.forEach(r=>{if(!r.date||!r.course||!r.first||!r.second)throw Error('Missing schedule columns.')
 ;(byDate[r.date]??=[]).push({a:+r.a,b:+r.b,first:r.first,second:r.second,course:r.course,nine:r.nine})})
 modify(x=>x.weeks=Object.keys(byDate).sort().map(date=>({date,matches:byDate[date]})));select(0)
 },note)}/></label>
 <small>date,a,b,course,nine,first,second<br/>{d.year}-05-10,1,2,Door Creek,Front,4:00 PM,4:08 PM</small>
 <div className="split"><select aria-label="Playing week" value={week} onChange={e=>select(+e.target.value)}>{d.weeks.map((w,i)=><option key={i} value={i}>Week {i+1} · {w.date}</option>)}</select>
 <button onClick={()=>{
 const last=d.weeks.at(-1)
 const date=last?new Date(Date.parse(last.date)+604800000).toISOString().slice(0,10):d.year+'-05-01'
 modify(x=>x.weeks.push({date,matches:Array.from({length:d.teams.length/2},(_,i)=>({a:i*2+1,b:i*2+2,course:courseList[0],nine:'Front',first:tee(960+i*16),second:tee(968+i*16)}))}))
 select(d.weeks.length)
 }}>Add week</button></div>
 {w&&<>
 <label>Play date<input type="date" value={w.date} onChange={e=>modify(x=>x.weeks[week].date=e.target.value)}/></label>
 <label><input type="checkbox" checked={!!w.cancelled} onChange={e=>modify(x=>x.weeks[week].cancelled=e.target.checked)}/> Canceled week · No points or handicap changes</label>
 {w.matches.map((m,i)=><article key={i} className="fixtureEdit">{['a','b','course','nine','first','second'].map((k,j)=><label key={k}>{['Team','Opponent','Course','Nine','First tee','Second tee'][j]}
 {j<4?<select value={m[k]} onChange={e=>modify(x=>x.weeks[week].matches[i][k]=j<2?+e.target.value:e.target.value)}>
 {(j<2?d.teams.map((_,idx)=>idx+1):j===2?courseList:['Front','Back']).map(v=><option key={v} value={v}>{j<2?teamName(v,d.captains):v}</option>)}</select>:
 <input value={m[k]} onChange={e=>modify(x=>x.weeks[week].matches[i][k]=e.target.value)}/>}</label>)}</article>)}
 {week===d.weeks.length-1&&<button onClick={()=>{modify(x=>x.weeks.pop());select(Math.max(0,week-1))}}>Remove last week</button>}
 </>}
 </>}
 {page==='Rules'&&<>
 <h3>League handicap</h3>
 <div className="split"><label>Base score<input type="number" value={d.rules.base} onChange={e=>modify(x=>x.rules.base=+e.target.value)}/></label><label>Adjustment (%)<input type="number" value={d.rules.percent} onChange={e=>modify(x=>x.rules.percent=+e.target.value)}/></label></div>
 <p>Under 3 scores requires an approved provisional handicap. At 3–7 scores use the best 2, 3, 4, 4 or 5 respectively. At eight, discard one low and one high from the latest eight eligible scores.</p>
 <h3>Match play</h3><p>Two points per hole and two for low net. A tie splits the points. A holed ten beats a pickup. Pairings follow handicap order.</p>
 <h3>Championship</h3><p>Four teams compete in flights A–E. Net scores earn 4, 3, 2 and 1 points. Ties split the available places.</p>
 </>}
 </fieldset>
 {!archive&&<div className="commit">
 <button disabled={busy} onClick={()=>save(false)}>{dirty?'Save changes':'Save season'}</button>
 {wizard.indexOf(page)<4&&<button disabled={busy} onClick={()=>save(false,wizard[wizard.indexOf(page)+1])}>Save &amp; next</button>}
 {!live&&<button disabled={busy} onClick={()=>save(true)}>Publish</button>}
 </div>}
 </>}
 {page==='Scoring'&&<>
 <p>Finalize in order. Only finalized weeks affect standings and future handicaps. Reopening a week also reopens later weeks and removes the championship result for recalculation.</p>
 {league.weeks.map((week,i)=><article className="task" key={i}><b>Week {i+1} · {week.date} · {week.final?'Official':week.cancelled?'Canceled':'Pending'}</b>
 <div className="split"><a href={'/schedule?week='+(i+1)}>Matchups →</a><a href={'/results?week='+(i+1)}>Review scores →</a></div>
 {week.final?<form onSubmit={e=>{e.preventDefault();if(confirmAction('Reopen this week and every later result?'))perform('reopen',{week:i+1,reason:values(e.currentTarget).reason})}}>
 <input name="reason" aria-label="Correction reason" required placeholder="Correction reason"/><button disabled={busy}>Reopen for correction</button></form>:
 <button disabled={busy||i!==Object.keys(data.finals).length} onClick={()=>{if(confirmAction('Finalize week '+(i+1)+'?'))perform('finalize',{week:i+1})}}>Finalize week {i+1}</button>}</article>)}
 </>}
 {page==='Championship'&&<>
 <p>Rank each flight by gross minus playing handicap. Lowest net earns 4 points, then 3, 2 and 1. Ties split the available points equally.</p>
 <p>Select the four qualified teams. Change a cutoff tie only after recording the qualification decision. All five flights play.</p>
 {league.championship&&<p>Champion · {teamName(league.championship.winner)} · <a href="/history">View results</a></p>}
 {finalists.length===4?<form onSubmit={e=>{
 e.preventDefault()
 const v=values(e.currentTarget),gross={}
 finalists.forEach(t=>league.teams[t-1].forEach(p=>gross[p.name]=Number(v['score-'+p.name])))
 if(confirmAction('Record championship results?'))perform('championship',{teams:finalists,winner:coin,date:v.date,course:v.course,decision:v.decision,gross})
 }}>
 <div className="split"><label>Date<input required type="date" name="date"/></label><label>Course<select name="course">{Object.keys(league.cards).map(n=><option key={n}>{n}</option>)}</select></label></div>
 {finalists.map((t,i)=><label key={i}>Qualifier {i+1}<select value={t} onChange={e=>qualify(finalists.map((z,j)=>i===j?+e.target.value:z))}>{league.standings.map(r=><option key={r.team} value={r.team}>{teamName(r.team)} · {r.points} pts</option>)}</select></label>)}
 {'ABCDE'.split('').map((flight,i)=><article className="task" key={i}><b>Flight {flight} · Gross scores</b><div className="split">{finalists.map(t=>{
 const name=league.teams[t-1][i].name
 return <label key={t}>{name} · {teamName(t)} · HCP {data.championshipHcp[name]}<input type="number" name={'score-'+name} required min="9" max="90"/></label>
 })}</div></article>)}
 <label>Qualification tie decision<input name="decision"/></label>
 <label>Coin flip after tied team points and low net<select value={coin} onChange={e=>flip(+e.target.value)}><option value={0}>Not needed</option>{finalists.map(t=><option key={t} value={t}>{teamName(t)}</option>)}</select></label>
 {league.weeks.some(w=>!w.final)&&<p>Finalize all regular weeks to confirm playing handicaps and record the championship.</p>}
 <button disabled={busy||league.weeks.some(w=>!w.final)||new Set(finalists).size!==4}>Calculate and record</button></form>:<p>At least four teams are required.</p>}
 </>}
 {page==='Announcements'&&<>
 <form onSubmit={e=>{e.preventDefault();const v=values(e.currentTarget);perform('announce',{...v,urgent:!!v.urgent,queue:!!v.queue})}}>
 <label>Headline<input required maxLength={72} name="title"/></label>
 <label>Message<textarea required name="message" maxLength={2000}/></label>
 <label><input type="checkbox" name="urgent"/> Urgent weather or schedule banner</label>
 <label><input type="checkbox" name="queue"/> Queue email for opted-in members</label>
 <button disabled={busy}>Publish announcement</button></form>
 {data.notices.map(n=><article className="task" key={n.id}><b>{n.title}</b><p>{n.message}</p>{n.visible?<button onClick={()=>perform('hide',{id:n.id})}>Unpublish</button>:'Archived'}</article>)}
 </>}
 {page==='Email'&&<>
 <p>{data.smtp?'Delivery enabled · '+data.host+' · '+data.sender:'Delivery disabled. Configure the SMTP secret on OpenShift. No messages leave this site until delivery is enabled and an admin sends the queue.'}</p>
 <p>Substitute requests queue notices for eligible golfers. Add addresses in Golfers. Members opt in under My account.</p>
 <label>Week<select value={week} onChange={e=>select(+e.target.value)}>{league.weeks.map((w,i)=><option key={i} value={i}>{w.date}</option>)}</select></label>
 <div className="split"><button disabled={busy} onClick={()=>perform('reminder',{week:week+1})}>Queue reminders</button><button disabled={busy} onClick={()=>perform('reminder',{week:week+1,results:true})}>Queue results</button></div>
 <h3>Email queue</h3>
 <button disabled={busy||!data.smtp} onClick={()=>confirmAction('Send up to 100 queued league emails now?')&&perform('send')}>Send queued mail</button>
 {data.mail.map(r=><article className="task" key={r.id}><b>{r.subject}</b><p>{r.recipient} · {r.status}</p>{r.status==='Queued'&&<button onClick={()=>perform('discard',{id:r.id})}>Discard</button>}</article>)}
 </>}
 {page==='Import'&&<>
 <p>Import historical nine-hole scores for existing golfers before finalizing the new season. Use an Access export or a CSV with one row per golfer per date.</p>
 <code>name,date,gross,course,team<br/>Eli Park,2026-05-11,43,Door Creek,1</code>
 <label>Scores CSV<input type="file" accept=".csv" onChange={e=>{check(false);upload([]);openFile(e,rows=>upload(rows),note)}}/></label>
 <p>{rows.length} rows · Missing scores and 99 are skipped. Existing records are preserved.</p>
 <button disabled={busy||!rows.length} onClick={()=>perform('import',{rows},out=>{check(true);note(out.message)})}>Validate import</button>
 {validated&&<button disabled={busy} onClick={()=>confirmAction('Import the validated history?')&&perform('import',{rows,commit:true})}>Import records</button>}
 </>}
 </div></div>
}
