"""Versioned season definitions, permanent golfer directory and immutable weekly results."""
import json,secrets,re,copy
from contextvars import ContextVar
from datetime import date,datetime,timedelta
from types import SimpleNamespace
from sqlalchemy import text
from psycopg.types.json import Jsonb
from fastapi import HTTPException
from rules import handicap,playing,standings,team_name

SCHEMA="""
CREATE TABLE IF NOT EXISTS seasons (
 key text PRIMARY KEY, definition jsonb NOT NULL, revision int NOT NULL DEFAULT 1,
 status text NOT NULL, created timestamptz DEFAULT now(), championship jsonb
);
CREATE UNIQUE INDEX IF NOT EXISTS one_live ON seasons(status) WHERE status='Published';
CREATE TABLE IF NOT EXISTS golfers (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, name text NOT NULL UNIQUE,
 estimate numeric, email text NOT NULL DEFAULT '', retired boolean DEFAULT false,
 notes text DEFAULT '', created timestamptz DEFAULT now()
);
ALTER TABLE golfers ADD COLUMN IF NOT EXISTS forward_eligible boolean NOT NULL DEFAULT false;
ALTER TABLE golfers ADD COLUMN IF NOT EXISTS use_forward boolean NOT NULL DEFAULT false;
ALTER TABLE coverage ADD COLUMN IF NOT EXISTS player text;
CREATE TABLE IF NOT EXISTS match_order (
 season text REFERENCES seasons, week int, matchup int, ordering jsonb NOT NULL, PRIMARY KEY(season,week,matchup)
);
CREATE UNIQUE INDEX IF NOT EXISTS golfer_name ON golfers(lower(name));
CREATE TABLE IF NOT EXISTS finals (
 season text REFERENCES seasons, week int, result jsonb NOT NULL, recorded timestamptz DEFAULT now(),
 scorer text NOT NULL, PRIMARY KEY(season,week)
);
CREATE TABLE IF NOT EXISTS imported_rounds (
 golfer bigint REFERENCES golfers, played date, gross int, course text, team text, PRIMARY KEY(golfer,played)
);
CREATE TABLE IF NOT EXISTS notices (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, title text, message text,
 urgent boolean, visible boolean DEFAULT true, created timestamptz DEFAULT now()
);
CREATE TABLE IF NOT EXISTS mail_queue (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, recipient text NOT NULL, subject text NOT NULL,
 message text NOT NULL, status text DEFAULT 'Queued', created timestamptz DEFAULT now(), error text
);
CREATE TABLE IF NOT EXISTS pairing_order (
 season text REFERENCES seasons, week int, ordering jsonb NOT NULL, PRIMARY KEY(season,week)
);
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS email_code text;
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS email_sent timestamptz;
ALTER TABLE scorers ADD COLUMN IF NOT EXISTS mail_opt boolean DEFAULT false
"""
def install(c):
    for q in SCHEMA.split(';'):
        c.execute(text(q))
    c.execute(text('SELECT pg_advisory_xact_lock(2027,0)'))
    c.execute(text("""INSERT INTO match_order
        SELECT DISTINCT o.season,o.week,e.matchup,o.ordering FROM pairing_order o
        JOIN league_edits e USING (season,week) ON CONFLICT DO NOTHING"""))
    if not c.scalar(text('SELECT count(*) FROM seasons')):
        with open('schedule.json',encoding='utf8') as f:
            d=json.load(f)
        for team in d['teams']:
            for p in team:
                c.execute(text('INSERT INTO golfers(name,estimate) VALUES(:name,:full) ON CONFLICT DO NOTHING'),p)
        c.execute(text("INSERT INTO seasons(key,definition,status) VALUES('preview-2027',:d,'Published')"),dict(d=Jsonb(d)))

def fail(reason,code=422):
    raise HTTPException(code,reason)

def check(ok,msg):
    if not ok: fail(msg)

def clean(name):
    return isinstance(name,str) and 1<=len(name)<=72 and name.strip()==name and not re.search(r'[|\x00-\x1f]',name)

def clock(value):
    return datetime.strptime(value.strip().upper(),'%I:%M %p')

def validate(d,known,final):
    check(clean(d['title']) and 1900<=d['year']<=2200,'Check the season title and year.')
    check(2<=len(d['teams'])<=40 and len(d['teams'])%2==0,'Use an even team count from 2 to 40.')
    check(0<=d['rules']['percent']<=100 and 25<=d['rules']['base']<=45,'Invalid handicap rules.')
    check(len(d['weeks'])<=60,'Maximum 60 weeks.')
    check(all(t in {str(i+1) for i in range(len(d['teams']))} for t in d['captains']),'Invalid captain team.')
    assigned=set()
    for i,team in enumerate(d['teams']):
        check(len(team)==5,'Each team needs five flight slots.')
        for p in team:
            n=p['name']
            if not n and not final: continue
            check(n in known,f"Choose a registered golfer for {team_name(i+1,d['captains'])}.")
            check(n not in assigned,f'{n} is assigned twice.')
            assigned.add(n)
            check(isinstance(p['full'],(float,int)) and -90<=p['full']<=90,'Enter a numeric starting handicap.')
        captain=d.get('captains',{}).get(str(i+1))
        check(not captain or any(p['name']==captain for p in team),'Choose a captain from their team.')
    for name,card in d['cards'].items():
        check(clean(name) and name not in ('__proto__','constructor','prototype'),'Invalid course name.')
        check(not card.get('source') or card['source'].startswith('https://'),'Scorecard sources must use HTTPS.')
        for field in ['rank','yards','par']:
            check(len(card[field])==18 and all(type(v) is int for v in card[field]),name+' needs 18 integer values for '+field)
        check(sorted(card['rank'])==list(range(1,19)),name+' needs unique stroke indexes 1–18.')
        check(all(1<=v<=999 for v in card['yards']) and all(3<=v<=6 for v in card['par']),name+' has invalid par or yardage.')
    check(not final or d['weeks'],'Add a weekly schedule before publishing.')
    last=''
    for i,w in enumerate(d['weeks']):
        label=f'Week {i+1}'
        check(date.fromisoformat(w['date']).year==d['year'] and w['date']>last and w['date'] not in d['breaks'],label+' must be in season, in order and outside league breaks.')
        last=w['date']
        teams=set()
        slots=set()
        for m in w['matches']:
            for t in [m['a'],m['b']]:
                check(type(t) is int and 1<=t<=len(d['teams']) and t not in teams,label+' has duplicate or invalid teams.')
                teams.add(t)
            check(m['course'] in d['cards'] and m['nine'] in ('Front','Back'),label+' needs a course and nine.')
            check(clock(m['first'])<clock(m['second']),label+' needs increasing tee times.')
            for key in ['first','second']:
                stamp=(m['course'],m['nine'],clock(m[key]))
                check(stamp not in slots,label+' has overlapping tee times.')
                slots.add(stamp)
        check(not final or len(teams)==len(d['teams']),label+' needs every team scheduled once.')
        w['matches'].sort(key=lambda x:clock(x['first']))
        if final:
            old=w.get('off',[])
            w['off']=[old[t] if t<len(old) and old[t] in [p['name'] for p in row] else row[(i+t+3)%5]['name'] for t,row in enumerate(d['teams'])]
    for day in d['breaks']:
        check(date.fromisoformat(day).year==d['year'],'Check holiday dates.')

def records(c):
    return [dict(r) for r in c.execute(text('SELECT id,name,estimate,email,retired,notes,forward_eligible,use_forward FROM golfers ORDER BY name')).mappings()]

def past(c,until=None):
    rows=[]
    for r in c.execute(text('SELECT g.name,i.* FROM imported_rounds i JOIN golfers g ON g.id=i.golfer')):
        rows.append(dict(name=r.name,date=str(r.played),gross=r.gross,course=r.course,team=r.team,season='Imported'))
    for r in c.execute(text('SELECT season,result FROM finals')):
        for game in r.result['games']:
            for pair in game['pairs']:
                for j,p in enumerate(pair):
                    if p['gross'] is not None:
                        rows.append(dict(p,date=r.result['date'],team=game['b' if j else 'a'],course=game['course'],season=r.season))
    return sorted([r for r in rows if not until or r['date']<until],key=lambda r:r['date'])

def roster_at(d,hist):
    return {i+1:[dict(p,flight='ABCDE'[j],full=hist.get(p['name'],p['full']),
                 hcp=playing(hist.get(p['name'],p['full'])),off=False,captain=d.get('captains',{}).get(str(i+1))==p['name'])
                 for j,p in enumerate(row)] for i,row in enumerate(d['teams'])}

context=ContextVar('league')
def ctx():
    return context.get()

def team_label(team):
    return team_name(team,ctx().data['captains'])

def load(c):
    row=c.execute(text("SELECT * FROM seasons WHERE status='Published'")).one()
    d=row.definition
    finals={x.week:x.result for x in c.execute(text('SELECT week,result FROM finals WHERE season=:s ORDER BY week'),dict(s=row.key))}
    prior=past(c)
    rosters=roster_at(d,{})
    teams={p['name']:t for t,players in rosters.items() for p in players}
    orders={(r.week,r.matchup):r.ordering for r in c.execute(text('SELECT * FROM match_order WHERE season=:s'),dict(s=row.key))}
    forward=set(c.execute(text('SELECT name FROM golfers WHERE forward_eligible AND use_forward')).scalars())
    calendar=[]
    for i,w in enumerate(d['weeks']):
        day=date.fromisoformat(w['date'])
        history={}
        for r in prior:
            if r['date']<w['date']:
                history.setdefault(r['name'],[]).append(r['gross'])
        h={n:handicap(v,d['rules']) for n,v in history.items() if len(v)>=3 and n in teams}
        if i+1 in finals: h=finals[i+1]['handicaps']
        w.update(iso=w['date'],day=day.strftime('%A'),date=day.strftime('%b ')+str(day.day),
                 handicaps=h,final=i+1 in finals,
                 forward=finals[i+1].get('forward',[]) if i+1 in finals else sorted(forward.intersection(teams)))
        players=roster_at(d,h)
        for match in w['matches']:
            order=orders.get((i+1,match['a']),h)
            for t in (match['a'],match['b']):
                for p,original in zip(players[t],rosters[t]):
                    p['pairOrder']=order.get(p['name'],original['full'])
                    p['forward']=p['name'] in w['forward']
        pool=[dict(next(p for p in players[t] if p['name']==name),team=t,off=True) for t,name in enumerate(w['off'],1)]
        calendar.append(dict(pool=pool,rosters=players,matches={str(m['a']):m for m in w['matches']}))
    d.update(key=row.key,revision=row.revision,standings=standings(d,list(finals.values())),championship=row.championship)
    return SimpleNamespace(key=row.key,revision=row.revision,data=d,finals=finals,teams=teams,rosters=rosters,schedule=calendar)

def editable(w):
    if w in ctx().finals:fail('Reopen the week before changing official results.',409)
    if ctx().data['weeks'][w-1].get('cancelled'):fail('This week is canceled.',409)
