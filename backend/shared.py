import json
import secrets
from hashlib import sha256
from threading import Lock
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, Field, StrictBool
from sqlalchemy import text
from psycopg.types.json import Jsonb

with open("schedule.json", encoding="utf8") as source:
    schedule = json.load(source)

router = APIRouter(prefix="/api")
hasher = PasswordHasher()
auth_lock = Lock()
cookie = "__Host-league"
schema = """
CREATE TABLE IF NOT EXISTS scorers (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    username text UNIQUE NOT NULL, password_hash text NOT NULL
);
CREATE TABLE IF NOT EXISTS scorer_sessions (
    digest text PRIMARY KEY, scorer bigint REFERENCES scorers NOT NULL,
    expires timestamptz NOT NULL DEFAULT now()+interval '14 days'
);
CREATE TABLE IF NOT EXISTS league_edits (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    season text NOT NULL, week int NOT NULL, matchup int NOT NULL,
    pair int NOT NULL, actor bigint REFERENCES scorers NOT NULL,
    recorded timestamptz DEFAULT clock_timestamp() NOT NULL,
    before_state jsonb, after_state jsonb NOT NULL
);
CREATE INDEX IF NOT EXISTS league_edits_lookup ON league_edits(season,week,matchup,pair,id)
"""
season = 'preview-2027'

def install(engine):
    global db
    db = engine
    with db.begin() as conn:
        for statement in schema.split(';'):
            conn.execute(text(statement))

def digest(token):
    return sha256(token.encode()).hexdigest()

def actor(c, req):
    return c.execute(text("""SELECT u.id,u.username FROM scorer_sessions s
        JOIN scorers u ON u.id=s.scorer WHERE digest=:key AND expires>now()"""),
        dict(key=digest(req.cookies.get(cookie,'')))).first()

def write_check(req):
    if req.headers.get('x-league') != '1':
        raise HTTPException(403, 'Use the league website.')

class Credentials(BaseModel):
    username: str = Field(pattern=r'^[a-zA-Z0-9_.-]{3,32}$')
    password: str = Field(min_length=12,max_length=128)

@router.post('/account/{action}')
def account(action:str, body:Credentials, request:Request, response:Response):
    write_check(request)
    name = body.username.lower()
    with auth_lock, db.begin() as c:
        if action=='register':
            uid=c.scalar(text("""INSERT INTO scorers(username,password_hash)
                VALUES(:name,:pw) ON CONFLICT DO NOTHING RETURNING id"""),
                dict(name=name,pw=hasher.hash(body.password)))
            if not uid:
                raise HTTPException(409,'Username already taken.')
        elif action=='login':
            row=c.execute(text('SELECT * FROM scorers WHERE username=:name'),dict(name=name)).first()
            try:
                if not row or not hasher.verify(row.password_hash,body.password):
                    raise VerifyMismatchError()
            except VerifyMismatchError:
                raise HTTPException(401,'Check your username and password.')
            uid=row.id
        else:
            raise HTTPException(404)
        token=secrets.token_urlsafe(32)
        c.execute(text('DELETE FROM scorer_sessions WHERE expires<=now() OR digest=:key'),
                  dict(key=digest(request.cookies.get(cookie,''))))
        c.execute(text('INSERT INTO scorer_sessions(digest,scorer) VALUES(:key,:uid)'),dict(key=digest(token),uid=uid))
    response.set_cookie(cookie,token,secure=True,httponly=True,samesite='lax',max_age=1209600)
    return name

@router.post('/logout')
def logout(request:Request,response:Response):
    write_check(request)
    with db.begin() as c:
        c.execute(text('DELETE FROM scorer_sessions WHERE digest=:key'),dict(key=digest(request.cookies.get(cookie,''))))
    response.delete_cookie(cookie,secure=True)

def fixture(w,m):
    if not 1<=w<=len(schedule) or str(m) not in schedule[w-1]['matches']:
        raise HTTPException(404,'Unknown matchup.')
    return schedule[w-1]['matches'][str(m)]

def latest(c,w):
    rows=c.execute(text("""SELECT DISTINCT ON (matchup,pair) matchup,pair,id,after_state
        FROM league_edits WHERE season=:s AND week=:w ORDER BY matchup,pair,id DESC"""),dict(s=season,w=w))
    return {(r.matchup,r.pair):dict(version=r.id,**r.after_state) for r in rows}

def options(w,m,states):
    opponent=fixture(w,m)['b']
    used={name for state in states.values() for name in state['subs']}
    return [p for p in schedule[w-1]['pool'] if p['team'] not in (m,opponent) and p['name'] not in used]

@router.get('/games/{w}/{m}')
def game(w:int,m:int,request:Request,response:Response):
    fixture(w,m)
    response.headers['Cache-Control']='no-store'
    with db.begin() as c:
        c.execute(text('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ'))
        user=actor(c,request)
        states=latest(c,w)
        pairs=[states.get((m,i),dict(version=0,subs=['',''],draft=None)) for i in range(4)]
        history=[]
        if user:
            history=c.execute(text("""SELECT e.id,e.recorded,e.pair,u.username,e.before_state,e.after_state
                FROM league_edits e JOIN scorers u ON u.id=e.actor
                WHERE season=:s AND week=:w AND matchup=:m ORDER BY e.id DESC"""),
                dict(s=season,w=w,m=m)).mappings().all()
        else:
            for p in pairs:
                p['draft']=None
        return dict(username=user.username if user else None,pairs=pairs,history=history,
                    pool=schedule[w-1]['pool'],available=options(w,m,states) if user else [])

class Draft(BaseModel):
    detail:StrictBool
    gross:tuple[str,str]
    points:tuple[str,str]
    holes:list[tuple[str,str]]=Field(min_length=9,max_length=9)

class Change(BaseModel):
    version:int
    username:str
    draft:Draft
    subs:tuple[str,str]

def validate(d):
    def good(x,lo,hi):
        return x=='' or (len(x)<=2 and x.isascii() and x.isdigit() and lo<=int(x)<=hi)
    if not (all(good(x,9,90) for x in d.gross)
            and all(x=='P' or good(x,1,10) for row in d.holes for x in row)
            and (d.points==('','') or (all(x and good(x,0,18) for x in d.points) and sum(map(int,d.points))==18))):
        raise HTTPException(422,'Check gross scores (9–90) and hole points (0–18).')

def started(d):
    return d and any(d['gross']+d['points']+[v for row in d['holes'] for v in row])

@router.put('/games/{w}/{m}/{pair}')
def edit(w:int,m:int,pair:int,body:Change,request:Request):
    write_check(request)
    fixture(w,m)
    if not 0<=pair<4:
        raise HTTPException(404)
    validate(body.draft)
    with db.begin() as c:
        user=actor(c,request)
        if not user or user.username!=body.username:
            raise HTTPException(401,'Sign in again before saving.')
        # Serialize weekly writes so a sub cannot be booked into two different matches.
        c.execute(text('SELECT pg_advisory_xact_lock(2027,:w)'),dict(w=w))
        states=latest(c,w)
        current=states.get((m,pair),{})
        if current.get('version',0)!=body.version:
            raise HTTPException(409,'Another scorer changed this pair. Review the latest entry.')
        previous=current.get('subs',['',''])
        after=body.model_dump(mode='json',include={'draft','subs'})
        if previous!=after['subs']:
            if started(current.get('draft')) or started(after['draft']):
                raise HTTPException(409,'Save an empty scorecard before changing players.')
            allowed={p['name'] for p in options(w,m,states)}
            picked=[n for n in body.subs if n]
            if len(set(picked))!=len(picked) or any(n and n!=previous[i] and n not in allowed for i,n in enumerate(body.subs)):
                raise HTTPException(409,'That substitute is unavailable. Refresh and choose another.')
        return c.scalar(text("""INSERT INTO league_edits(season,week,matchup,pair,actor,before_state,after_state)
            VALUES(:s,:w,:m,:i,:a,:old,:new) RETURNING id"""),dict(s=season,w=w,m=m,i=pair,a=user.id,
            old=Jsonb(current) if current else None,new=Jsonb(after)))
