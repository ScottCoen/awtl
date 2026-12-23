import React, {useState} from "react"
import {createRoot} from "react-dom/client"
import "./style.css"

const rounds = [["May 10","Door Creek","Front","Team 4","4:08"],["May 17","Meadows","Back","Team 8","4:24"],["May 24","Door Creek","Back","Team 3","4:16"]]
function App(){
  const [week, select] = useState(0)
  const [date,course,nine,opponent,time] = rounds[week]
  return <main>
    <header><b>⛳ White Tee League</b><small>2027 · Sample data</small></header>
    <section>
      <svg viewBox="0 0 400 240" aria-hidden="true">
        <circle cx="310" cy="92" r="52" fill="#ffe6ae"/>
        <path d="M0 210 Q200 80 400 140 V240 H0" fill="#659894"/>
        <path d="M0 190 Q180 250 400 118 V240 H0" fill="#377c70"/>
        <ellipse cx="284" cy="200" rx="111" ry="18" fill="#acd59c"/>
        <path d="M290 200V60" stroke="white" strokeWidth="4"/>
        <path d="M292 60l68 19-68 15" fill="#ee3847"/>
      </svg>
      <article>WEEK {week+1} &nbsp; / &nbsp; {date.toUpperCase()}
      <h1>{course}</h1>{nine} nine · {time} PM
      <p>Team 7 vs. {opponent}</p></article>
    </section>
    <h2>Monday schedule</h2>
    {rounds.map(([day,place,side,,tee],i)=><button key={day} aria-pressed={week===i} onClick={()=>select(i)}>
      <b>{day}</b><span>{place}<small>{side} nine</small></span>{tee} PM</button>)}
    <footer>American Family White Tee Golf League · Development preview</footer>
  </main>
}
createRoot(document.getElementById("root")!).render(<App/>)
