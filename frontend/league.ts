export type Player={forward:boolean,name:string,full:number,hcp:number,flight:string,captain:boolean,off:boolean}
export type Match={a:number,b:number,course:string,nine:string,first:string,second:string}
export const league=(window as any).league
export const weeks:{date:string,day:string,iso:string,handicaps:Record<string,number>,matches:Match[],off:string[],forward:string[],final:boolean,cancelled:boolean}[]=league.weeks
export const cards=league.cards
export const names:string[]=league.teams.map(t=>t.map(p=>p.name).join('|'))
export function roster(team:number,w:number,mode=0):Player[]{
 return league.teams[team-1].map((p,i)=>{
 const full=weeks[w]?.handicaps?.[p.name]??p.full
 return {...p,forward:weeks[w]?.forward?.includes(p.name),full,hcp:Math.sign(full)*Math.round(Math.abs(full)),flight:'ABCDE'[i],off:weeks[w]?.off[team-1]===p.name,captain:league.captains?.[team]===p.name}
 })
}
export function lineup(m:Match,w:number,mode=0){
 const active=(n:number)=>roster(n,w).filter(p=>!p.off).sort((a,b)=>a.full-b.full)
 const right=active(m.b)
 return active(m.a).map((left,i)=>({left,right:right[i],time:i<2?m.first:m.second}))
}
