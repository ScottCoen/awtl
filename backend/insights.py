"""Regular-season statistics. The preview never writes to league tables."""
from collections import defaultdict
from datetime import date, timedelta
from functools import lru_cache
import json
import random

from fastapi import APIRouter, Request, Response
from sqlalchemy import text

import shared
import seasons
from rules import counting, handicap, playing, score

router=APIRouter(prefix='/api')


def members(d):
    return {p['name']:dict(team=t, flight='ABCDE'[i], start=p['full'])
            for t,team in enumerate(d['teams'],1) for i,p in enumerate(team)}


def enrich(rows, formulas):
    histories=defaultdict(list)
    rows.sort(key=lambda r:r['date'])
    for i,r in enumerate(rows):
        r['id']=i
        history=histories[r['name']]
        formula=formulas[r['season']]
        before=handicap(history,formula)
        if before is not None and 'hcp' not in r:
            r.update(full=before,hcp=playing(before),net=r['gross']-playing(before))
        history.append(r['gross'])
        after=handicap(history,formula)
        r.update(after=after, counting=counting(history[-8:]))
    return rows


def official(c):
    d=seasons.ctx().data
    formulas={}
    rosters={}
    captains={}
    titles={}
    cutoffs={}
    rows=[]
    for r in c.execute(text("SELECT g.name,i.* FROM imported_rounds i JOIN golfers g ON g.id=i.golfer")):
        key='import-'+str(r.played.year)
        formulas[key]=d['rules']
        titles[key]=str(r.played.year)+' · Imported'
        rows.append(dict(name=r.name, team=r.team or None, date=str(r.played),gross=r.gross,
                         course=r.course or 'Unknown',season=key))
    for s in c.execute(text("SELECT key,definition FROM seasons WHERE status!='Draft' ORDER BY created")):
        rosters[s.key]=members(s.definition)
        captains[s.key]=s.definition['captains']
        formulas[s.key]=s.definition['rules']
        titles[s.key]=s.definition['title']
        cutoffs[s.key]=s.definition['weeks'][0]['date']
        for final in c.execute(text("SELECT result FROM finals WHERE season=:s ORDER BY week"),dict(s=s.key)).scalars():
            for game in final['games']:
                start=0 if game['nine']=='Front' else 9
                card=s.definition['cards'][game['course']]
                for pair in game['pairs']:
                    for j,p in enumerate(pair):
                        if p['gross'] is None:
                            continue
                        meta=rosters[s.key][p['name']]
                        rows.append(dict(p,season=s.key,week=final['week'],date=final['date'],team=game['b' if j else 'a'],
                                         flight=meta['flight'],course=game['course'],nine=game['nine'],
                                         opponent=pair[1-j]['name'],par=card['par'][start:start+9],rank=card['rank'][start:start+9]))
    return dict(rows=enrich(rows,formulas),rosters=rosters,captains=captains,titles=titles,formulas=formulas,cutoffs=cutoffs,sample=False)


@lru_cache(maxsize=1)
def samples():
    with open('schedule.json',encoding='utf8') as stream:
        d=json.load(stream)
    rng=random.Random(817)
    roster=members(d)
    skill={n:rng.uniform(-4,2) for n in roster}
    history=defaultdict(list)
    rows=[]
    titles={}
    for year in (2025,2026):
        key=str(year)
        titles[key]=key+' · Sample'
        order=list(range(1,13))
        for w in range(15):
            day=date(year,5,5 if year==2025 else 4)+timedelta(weeks=w+(w>=3)+(w>=9))
            active={}
            for t,team in enumerate(d['teams'],1):
                active[t]=[]
                for i,p in enumerate(team):
                    if i==(t+w)%5:
                        continue
                    n=p['name']
                    h=handicap(history[n],d['rules'])
                    full=p['full'] if h is None else h
                    active[t].append(dict(name=n,full=full,hcp=playing(full)))
                active[t].sort(key=lambda p:p['full'])
            for k in range(6):
                a,b=order[k],order[-k-1]
                course=list(d['cards'])[(k+w)%2]
                card=d['cards'][course]
                start=9*((w+k//2)%2)
                nine='Back' if start else 'Front'
                par=card['par'][start:start+9]
                ranks=card['rank'][start:start+9]
                for pair in zip(active[a],active[b]):
                    columns=[]
                    for p in pair:
                        n=p['name']
                        ability=roster[n]['start']+skill[n]*((year-2025)*15+w)/29
                        form=rng.gauss(0,.23)
                        column=[]
                        for base,rank in zip(par,ranks):
                            strokes=round(rng.gauss(ability/9+.12+form+(9.5-rank)*.04,.87))
                            column.append(str(min(10,max(2,base-2,base+strokes))))
                        columns.append(column)
                    draft=dict(detail=True,holes=list(zip(*columns)),gross=['',''])
                    for j,p in enumerate(score(draft,pair,card,nine)):
                        name=p['name']
                        history[name].append(p['gross'])
                        rows.append(dict(p,season=key,week=w+1,date=str(day),team=[a,b][j],flight=roster[name]['flight'],
                                         course=course,nine=nine,opponent=pair[1-j]['name'],par=par,rank=ranks,holes=columns[j]))
            order=[order[0],order[-1],*order[1:-1]]
    formulas={k:d['rules'] for k in titles}
    captains={k:{str(i):team[0]['name'] for i,team in enumerate(d['teams'],1)} for k in titles}
    return dict(rows=enrich(rows,formulas),rosters={k:roster for k in titles},titles=titles,captains=captains,formulas=formulas,sample=True)


@router.get('/stats')
def stats(request:Request,response:Response,sample:bool=False):
    response.headers['Cache-Control']='private, no-store'
    with shared.transaction(request) as c:
        shared.signed(c,request)
        if sample:
            seasons.check(seasons.ctx().key=='preview-2027','Sample stats are only available in the preview.')
            return samples()
        return official(c)

