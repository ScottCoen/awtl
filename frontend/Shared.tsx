import React,{useState,useEffect,useRef} from 'react'
import {lineup,type Match,type Player} from './league'
import type {Draft} from './Scores'

export type Entry={version:number,subs:string[],draft:Draft|null}
type Sub=Player & {team:number}
type Event={id:number,pair:number,recorded:string,username:string,before_state:Entry|null,after_state:Entry}
export type Game={openings:{pair:number,side:number}[],groups:ReturnType<typeof lineup>,leaders:Record<string,string>,rights:{score:boolean[],manage:boolean[]},username:string|null,pairs:Entry[],pool:Sub[],available:Sub[],history:Event[]}
export async function send(url:string,body:unknown,method='POST'){
 const response=await fetch(url,{method,headers:{'Content-Type':'application/json','X-League':'1','X-Season':(window as any).league.key,'X-Revision':String((window as any).league.revision)},body:JSON.stringify(body)})
 const data=await response.json()
 if(!response.ok)throw Error(typeof data.detail==='string'?data.detail:data.detail?.[0]?.msg||'Check the fields and try again.')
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
 return game.groups.map((pair,i)=>{
  const [a,b]=game.pairs[i].subs.map(name=>game.pool.find(p=>p.name===name))
  return {...pair,left:a||pair.left,right:b||pair.right}
 })
}
export function changes(before:Entry|null,after:Entry,offset:number,names:string[]){
 const notes:string[]=[]
 function add(field:string,old:string|undefined,value:string){
  if((old||'')!==value)notes.push(field+' · '+(old||'—')+' → '+(value||'—'))
 }
 const d=after.draft,prev=before?.draft
 if((d?.exception||'normal')!==(prev?.exception||'normal'))notes.push('Outcome · '+(d?.exception||'normal'))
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
 const original=game.groups
 return <details className="activity"><summary>Scoring activity ({game.history.length})</summary>
 <small>Times shown on your device · P means picked up</small>
 {game.history.map(e=>{
 const p=original[e.pair]
 return <div key={e.id}><b>{e.username} · Match {e.pair+1}</b><small>{new Date(e.recorded).toLocaleString()}</small>
 {changes(e.before_state,e.after_state,m.nine==='Front'?0:9,[p.left.name,p.right.name]).map((s,i)=><div key={i}>{s}</div>)}</div>
 })}</details>
}

