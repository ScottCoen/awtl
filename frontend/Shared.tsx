import React,{useState,useEffect,useRef} from 'react'
import {lineup,type Match,type Player} from './league'
import type {Draft} from './Scores'

export type Entry={version:number,subs:string[],draft:Draft|null}
type Sub=Player & {team:number}
type Event={id:number,pair:number,recorded:string,username:string,before_state:Entry|null,after_state:Entry}
export type Game={username:string|null,pairs:Entry[],pool:Sub[],available:Sub[],history:Event[]}
export async function send(url:string,body:unknown,method='POST'){
 const response=await fetch(url,{method,headers:{'Content-Type':'application/json','X-League':'1'},body:JSON.stringify(body)})
 const data=await response.json()
 if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:'Check the fields and try again.')
 return data
}
export const endpoint=(w:number,m:Match)=>'/api/games/'+(w+1)+'/'+m.a
export function useGame(w:number,m?:Match){
 const [game,set]=useState<Game>()
 const [offline,fail]=useState(false)
 const request=useRef(0)
 async function refresh(){
  if(!m)return
  const id=++request.current
  try{
   const res=await fetch(endpoint(w,m),{cache:'no-store'})
   if(!res.ok)throw Error()
   const data=await res.json()
   if(id===request.current){set(data);fail(false)}
  }catch{if(id===request.current)fail(true)}
 }
 useEffect(()=>{
  refresh()
  const timer=setInterval(()=>{if(!document.hidden)refresh()},5000)
  window.addEventListener('focus',refresh)
  return ()=>{clearInterval(timer);window.removeEventListener('focus',refresh)}
 },[])
 return {game,refresh,offline}
}
export function playing(m:Match,w:number,game:Game){
 return lineup(m,w,0).map((pair,i)=>{
  const [a,b]=game.pairs[i].subs.map(name=>game.pool.find(p=>p.name===name))
  return {...pair,left:a||pair.left,right:b||pair.right}
 })
}
export function Login({refresh}:{refresh:()=>void}){
 const [register,toggle]=useState(false)
 const [message,note]=useState('')
 const [pending,wait]=useState(false)
 return <form className="account" onSubmit={async e=>{
  e.preventDefault()
  const values=Object.fromEntries(new FormData(e.currentTarget))
  wait(true)
  try{await send('/api/account/'+(register?'register':'login'),values);refresh()}
  catch(e){note((e as Error).message)}finally{wait(false)}
 }}>
 <h2>{register?'Create scorer account':'Sign in to score'}</h2>
 <p>Use a separate account for each person. Other scorers see your username in the activity log. All registered testers can edit sample matches.</p>
 <label>Username<input name="username" required autoComplete="username" pattern="[A-Za-z0-9_.\-]{3,32}" minLength={3} maxLength={32}/></label>
 <small>3–32 letters, numbers, periods, underscores or hyphens</small>
 <label>Password · 12 or more characters<input name="password" required type="password" autoComplete={register?'new-password':'current-password'} minLength={12} maxLength={128}/></label>
 {message&&<p role="alert">{message}</p>}
 <button disabled={pending} className="primary">{register?'Create account':'Sign in'}</button>
 <button type="button" onClick={()=>{toggle(!register);note('')}}>{register?'Already registered? Sign in':'New scorer? Create account'}</button>
 </form>
}
export function changes(before:Entry|null,after:Entry,offset:number,names:string[]){
 const notes:string[]=[]
 function add(field:string,old:string|undefined,value:string){
  if((old||'')!==value)notes.push(field+' · '+(old||'—')+' → '+(value||'—'))
 }
 const d=after.draft,prev=before?.draft
 if(!!d?.detail!==!!prev?.detail)notes.push(d?.detail?'Switched to hole by hole':'Switched to quick entry')
 names.forEach((original,j)=>{
  const name=after.subs[j]||original
  add('Player',before?.subs[j]||original,name)
  if(!d)return
  add(name+' gross',prev?.gross[j],d.gross[j])
  add(name+' hole points',prev?.points[j],d.points[j])
  d.holes.forEach((row,k)=>add(name+' hole '+(offset+k+1),prev?.holes[k][j],row[j]))
 })
 return notes
}
export function Audit({game,w,m}:{game:Game,w:number,m:Match}){
 const original=lineup(m,w,0)
 return <details className="activity"><summary>Scoring activity ({game.history.length})</summary>
 <small>Times shown on your device · P means picked up</small>
 {game.history.map(e=>{
 const p=original[e.pair]
 return <div key={e.id}><b>{e.username} · Match {e.pair+1}</b><small>{new Date(e.recorded).toLocaleString()}</small>
 {changes(e.before_state,e.after_state,m.nine==='Front'?0:9,[p.left.name,p.right.name]).map((s,i)=><div key={i}>{s}</div>)}</div>
 })}</details>
}
