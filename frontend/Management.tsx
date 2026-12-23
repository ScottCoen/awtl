import React,{useEffect,useState} from 'react'
import {type Me,Gate,useMinimum} from './Account'
import {send} from './Shared'
import {names,weeks} from './league'
import './management.css'

type User=Me & {id:number,enabled:boolean}
type Directory={users:User[],pool:{team:number,name:string}[][],logs:{id:number,who:string,action:string,subject:string,recorded:string,details:any}[]}
export function Management({me,initial}:{initial?:string,me?:Me|null}){
 const [data,load]=useState<Directory>()
 const [msg,notify]=useState('')
 const [busy,wait]=useState(false)
 const [search,filter]=useState('')
 const [team,choose]=useState(me?.team||1)
 const minimum=useMinimum()
 const admin=me?.role==='Admin'
 const t=admin?team:me?.team
 const [tab,select]=useState(initial||'Users')
 async function refresh(){
  const r=await fetch('/api/management')
  if(!r.ok)throw Error('Access denied. Refresh to check your role.')
  load(await r.json())
 }
 useEffect(()=>{if(me&&me.role!=='Member'){choose(me.team||1);refresh().catch(e=>notify(e.message))}},[me])
 if(me===undefined)return <p>Loading…</p>
 if(!me)return <Gate/>
 if(me.role==='Member')return <p>Only administrators and team officers can manage the league.</p>
 async function apply(path:string,values:unknown,method='PUT'){
  wait(true);notify('')
  try{await send('/api/management/'+path,values,method);await refresh();notify('Saved.');if(path==='users/'+data?.users.find(u=>u.username===me?.username)?.id)location.reload()}
  catch(e){notify((e as Error).message)}finally{wait(false)}
 }
 if(!data)return <p>{msg||'Loading accounts…'}</p>
 const users=data.users
 const roster=names[(t||1)-1].split('|')
 const officers=users.filter(u=>u.enabled&&u.team===t)
 return <div className="management">
 {admin&&!initial&&<div className="methods">{['Users','Teams','Activity'].map(v=><button key={v} aria-pressed={tab===v} onClick={()=>{select(v);notify('')}}>{v}</button>)}</div>}
 {msg&&<div className="feedback" role="status">{msg}</div>}
 {admin&&tab==='Users'?<>
 <details><summary>Create an account</summary>
 <form onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const v=Object.fromEntries(new FormData(form));form.reset();apply('create',v,'POST')}}>
 <label>Username<input required name="username" pattern="[A-Za-z0-9_.\-]{3,32}"/></label>
 <label>Initial password · {minimum} characters minimum<input required name="password" type="password" autoComplete="new-password" minLength={minimum} maxLength={128}/></label>
 <button className="primary" disabled={busy}>Create member</button></form></details>
 <p>{users.length} accounts · {users.filter(u=>u.golfer).length} linked golfers</p>
 <input type="search" aria-label="Find user" placeholder="Find username, golfer or role" value={search} onChange={e=>filter(e.target.value)}/>
 {users.filter(u=>[u.username,u.golfer,u.role].join(' ').toLowerCase().includes(search.toLowerCase())).sort((a,b)=>b.id-a.id).map(u=>
 <details key={JSON.stringify(u)}><summary>@{u.username} · {u.role}{!u.enabled?' · Disabled':''}<small>{u.golfer?u.golfer+' · Team '+u.team:'Awaiting golfer link'}</small></summary>
 <form onSubmit={e=>{e.preventDefault();const v=new FormData(e.currentTarget);apply('users/'+u.id,{golfer:v.get('golfer')||null,role:v.get('role'),enabled:v.has('enabled')})}}>
 <label>Linked golfer<select name="golfer" defaultValue={u.golfer||''}><option value="">Unlinked</option>{names.map((group,i)=><optgroup key={i} label={'Team '+(i+1)}>{group.split('|').map(g=><option key={g} value={g} disabled={users.some(other=>other.id!==u.id&&other.golfer===g)}>{g}</option>)}</optgroup>)}</select></label>
 <label>Role<select name="role" defaultValue={u.role}>{['Admin','Captain','Vice Captain','Member'].map(r=><option key={r}>{r}</option>)}</select></label>
 <label className="enabled"><input type="checkbox" name="enabled" defaultChecked={u.enabled}/> Active account</label>
 <button className="primary" disabled={busy}>Save account</button></form></details>)}</>:admin&&tab==='Activity'?
 data.logs.map(l=><details key={l.id}><summary>{l.action} · {l.subject}<small>{l.who} · {new Date(l.recorded).toLocaleString()}</small></summary><pre>{JSON.stringify(l.details,null,2)}</pre></details>):
 <>
 {admin&&<label>Team<select value={t||1} onChange={e=>{choose(+e.target.value);notify('')}}>{names.map((_,i)=><option key={i} value={i+1}>Team {i+1}</option>)}</select></label>}
 <h2>Team {t}</h2>
 {roster.map(g=><div key={g} className="row">{g}<small>{officers.find(u=>u.golfer===g)?.role||'Unlinked'}</small></div>)}
 {me.role==='Captain'&&<form key={JSON.stringify(officers)} onSubmit={e=>{e.preventDefault();apply('vice',{uid:Number(new FormData(e.currentTarget).get('uid'))||null},'POST')}}>
 <label>Vice Captain<select name="uid" defaultValue={officers.find(u=>u.role==='Vice Captain')?.id||''}><option value="">None</option>
 {officers.filter(u=>['Member','Vice Captain'].includes(u.role)).map(u=><option key={u.id} value={u.id}>{u.golfer}</option>)}</select></label>
 <small>Only active members linked to this team can be selected.</small>
 <button className="primary" disabled={busy}>Save vice captain</button></form>}
 <h3>Weekly rotation</h3>
 {weeks.map((week,i)=>{
 const match=week.matches.find(m=>m.a===t||m.b===t)
 const off=data.pool[i].find(p=>p.team===t)?.name
 return <form key={i+'-'+t+'-'+off} onSubmit={e=>{e.preventDefault();apply('rotation/'+(i+1)+'/'+t,{golfer:new FormData(e.currentTarget).get('off')})}}>
 <a href={'/matchup?week='+(i+1)+'&match='+match?.a}>Week {i+1} · {week.date} · {match?.course} →</a>
 <label>Off this week<select name="off" defaultValue={off}>{roster.map(g=><option key={g}>{g}</option>)}</select></label>
 <button className="primary" disabled={busy}>Save week {i+1}</button></form>
 })}</>}
 </div>
}
