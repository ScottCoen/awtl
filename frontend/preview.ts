export const names=[
 'Eli Park|Noah Walsh|Drew Reed|Nina Ross|Alan Cook',
 'Maya Clark|Jeff Lee|Owen Baker|Chris West|Andy Dunn',
 'Leo Foster|Taylor Gray|Troy King|Doug Banks|Tom Blake',
 'Lisa Nash|Alex Stone|Ben Finch|Dale Frost|Ray Ford',
 'Mark Hayes|Matt Kane|Ian Chen|Sara Morris|Dan Potter',
 'Kim Ellis|Dave Ortiz|Ken Wolf|Max Webb|Wes Brooks',
 'Pat Davis|Scott Lane|Jordan Bell|Lee Palmer|Morgan Dale',
 'Rick Hale|Sam Cole|Lou Drake|Nate Mason|Jan Vaughn',
 'Jo Hill|Vic Hart|Joe Boyd|Eric Young|Rob Lane',
 'Will Price|Kai Flores|Jess Moore|Joel Woods|Tim Lake',
 'Cal Watts|Amir Khan|Pete Reed|Jill Ryder|Roy Fox',
 'Anne James|Paul Long|Neil Green|Gene Hall|Bill Cole'
]
export function roster(team:number,w:number,mode:number){
 const off=team===7?(mode===1?1:[4,3,2][w]):(team+w+2)%5
 return names[team-1].split('|').map((name,i)=>{
  const full=name==='Scott Lane'?9.12:Math.round(([2,7,11,15,20][i]+((team*7+i*3)%29)*.16)*100)/100
  return {name,full,hcp:Math.round(full),flight:'ABCDE'[i],off:i===off,captain:i===team%5}
 })
}
export type Player=ReturnType<typeof roster>[number]
export type Match={a:number,b:number,course:'Door Creek'|'The Bridges',nine:string,first:string,second:string}
export function lineup(m:Match,w:number,mode:number){
 const active=(n:number)=>roster(n,w,mode).filter(p=>!p.off).sort((a,b)=>a.full-b.full)
 const right=active(m.b)
 return active(m.a).map((left,i)=>({left,right:right[i],time:i<2?m.first:m.second}))
}
// Sample start times in minutes after noon. Both groups start eight minutes apart.
const rounds = [
 {date:'May 10',courses:[['Door Creek','Front',[[1,2,232],[7,4,248],[3,5,264]]],['The Bridges','Back',[[6,9,240],[8,10,256],[11,12,272]]]]},
 {date:'May 17',courses:[['Door Creek','Back',[[1,3,240],[4,6,256],[10,11,272]]],['The Bridges','Back',[[2,5,232],[9,12,248],[7,8,264]]]]},
 {date:'May 24',courses:[['Door Creek','Back',[[7,3,256],[1,6,240],[2,9,272]]],['The Bridges','Front',[[4,8,240],[5,11,256],[10,12,272]]]]}
] as const
const tee=(minute:number)=>Math.floor(minute/60)+':'+String(minute%60).padStart(2,'0')+' PM'
export const weeks=rounds.map(({date,courses})=>({
 date, matches:courses.flatMap(([course,nine,pairs])=>pairs.map(([a,b,start])=>{return {a,b,course,nine,start,first:tee(start),second:tee(start+8)}
 })).sort((a,b)=>a.start-b.start)
}))


export const cards={
 'Door Creek':{
  source:'https://golfimprovement.ai/course/11397-door-creek-golf-course',
  rank:[11,1,5,3,15,7,9,17,13,2,18,8,12,16,6,10,4,14],
  par:[4,4,4,5,3,4,4,3,4,4,3,4,4,3,5,4,5,4],
  yards:[344,374,334,499,114,386,410,159,315,388,177,365,314,137,484,399,486,378]},
 'The Bridges':{
  source:'https://www.golfthebridges.com/aboutus/course-info-scorecard/',
  rank:[9,1,15,11,13,5,7,17,3,6,4,16,10,8,2,18,12,14],
  par:[4,5,3,4,4,4,4,3,5,4,5,3,4,4,5,3,4,4],
  yards:[331,510,148,325,308,382,344,138,547,360,493,159,350,380,536,134,323,325]}
}
