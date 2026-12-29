"""Nine-hole league rules. All scores in history are eligible gross scores."""
from decimal import Decimal, ROUND_HALF_UP
from collections import defaultdict

def team_name(team,captains):
    name=captains.get(str(team),'').strip()
    if not name:
        return f'Team {team}'
    last=name.split()[-1]
    matches=[n.strip() for n in captains.values() if n.strip() and n.split()[-1].lower()==last.lower()]
    if len(matches)==1:
        return 'Team '+last
    first=name[0].upper()
    suffix=f' (#{team})' if sum(n[0].upper()==first for n in matches)>1 else ''
    return f'Team {first}. {last}{suffix}'

def playing(value):
    return int(Decimal(str(value)).quantize(Decimal(1), rounding=ROUND_HALF_UP))

def counting(scores):
    """Indexes within the latest eight, breaking equal scores chronologically."""
    n=len(scores)
    if n<3:
        return []
    ordered=sorted(range(n),key=scores.__getitem__)
    return ordered[1:-1] if n==8 else ordered[:{3:2,4:3,5:4,6:4,7:5}[n]]

def handicap(history,rules):
    scores=history[-8:]
    selected=[scores[i] for i in counting(scores)]
    if not selected:
        return None
    average=Decimal(sum(selected))/len(selected)
    return float(((average-rules['base'])*Decimal(str(rules['percent']))/100).quantize(Decimal('.0001'),rounding=ROUND_HALF_UP))

def award(a,b):
    return 1 if a==b else 2 if a<b else 0

def score(d,players,card,side):
    """Return the official result for both players or raise on incomplete inputs."""
    if not d:
        raise ValueError('Missing scorecard')
    start=0 if side=='Front' else 9
    ranks=card['rank'][start:start+9]
    par=sum(card['par'][start:start+9])
    h=[p['hcp'] for p in players]
    case=d.get('exception') or 'normal'
    gross=[int(x) if x else None for x in d['gross']]
    bonus=None
    hole=None
    if case=='weather':
        gross=[None,None]
        pts=10
    elif case.startswith('absent'):
        present=1 if case=='absent0' else 0
        gross[1-present]=None
        if gross[present] is None:
            raise ValueError('Enter the present golfer’s gross')
        diff=gross[present]-h[present]-par
        win=17 if diff<=-4 else 16 if diff==-3 else 15 if diff==-2 else 14 if diff<=2 else max(10,16-diff)
        pts=20-win if present else win
    else:
        if case.startswith('late'):
            missing=int(case[-1])
            gross[missing]=None
            if gross[1-missing] is None or not d['points'][0]:
                raise ValueError('Enter opponent gross and agreed hole points including forfeits')
            bonus=2*missing
            hole=int(d['points'][0])
        else:
            if d['detail']:
                gross=[0,0]
                hole=0
                for k,(a,b) in enumerate(d['holes']):
                    if not a or not b:
                        raise ValueError('Incomplete hole scores')
                    x,y=(10 if v=='P' else int(v) for v in (a,b))
                    gross[0]+=x
                    gross[1]+=y
                    diff=h[0]-h[1]
                    strokes=abs(diff)//9+int(sorted(ranks).index(ranks[k])<abs(diff)%9)
                    if x==y==10 and 'P' in (a,b):
                        hole+=award(int(a=='P'),int(b=='P'))
                    else:
                        hole+=award(x-(strokes if diff>0 else 0),y-(strokes if diff<0 else 0))
            else:
                if None in gross or not d['points'][0]:
                    raise ValueError('Enter gross scores and hole points')
                hole=int(d['points'][0])
            bonus=award(gross[0]-h[0],gross[1]-h[1])
        pts=hole+bonus
    return [dict(name=p['name'],hcp=h[i],full=p['full'],gross=gross[i],
                 net=None if gross[i] is None else gross[i]-h[i],points=pts if i==0 else 20-pts,
                 hole=None if hole is None else (hole if i==0 else 18-hole),
                 bonus=None if bonus is None else (bonus if i==0 else 2-bonus),exception=case)
            for i,p in enumerate(players)]

def standings(definition,finals):
    table={i+1:dict(team=i+1,played=0,points=0,bonus=0) for i in range(len(definition['teams']))}
    heads=defaultdict(int)
    for result in finals:
        for game in result['games']:
            for side,t in enumerate([game['a'],game['b']]):
                row=table[t]
                pts=sum(p[side]['points'] for p in game['pairs'])
                row['played']+=1
                row['points']+=pts
                row['bonus']+=sum(p[side]['bonus'] or 0 for p in game['pairs'])
                heads[t,game['a'] if side else game['b']]+=pts
    for t,row in table.items():
        row['head']=sum(heads[t,r] for r,x in table.items() if r!=t and x['points']==row['points'])
    rows=sorted(table.values(),key=lambda r:(-r['points'],-r['head'],-r['bonus']))
    for i,r in enumerate(rows):
        r['tie']=any(o['team']!=r['team'] and all(o[k]==r[k] for k in ['points','head','bonus']) for o in rows)
    return rows
def championship(definition,qualifiers,gross,handicaps):
    """Rank net scores within each flight. Each flight distributes exactly ten points."""
    if len(set(qualifiers))!=4: raise ValueError('Select four qualifying teams.')
    results=[]
    totals={t:dict(team=t,points=0,net=0) for t in qualifiers}
    for slot in range(5):
        flight=[]
        for team in qualifiers:
            p=definition['teams'][team-1][slot]
            name=p['name']
            value=gross.get(name)
            if type(value)!=int or not 9<=value<=90:raise ValueError('Enter nine-hole gross for '+name)
            hcp=playing(handicaps.get(name,p['full']))
            flight.append(dict(team=team,name=name,hcp=hcp,gross=value,net=value-hcp))
        for p in flight:
            lower=sum(other['net']<p['net'] for other in flight)
            tied=sum(other['net']==p['net'] for other in flight)
            p['points']=4-lower-(tied-1)/2
            totals[p['team']]['points']+=p['points']
            totals[p['team']]['net']+=p['net']
        results.append(sorted(flight,key=lambda p:p['net']))
    return dict(flights=results,teams=sorted(totals.values(),key=lambda t:(-t['points'],t['net'])))
