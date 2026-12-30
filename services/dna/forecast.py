"""Offline seasonal baselines. No API or live forecast publication."""
from dataclasses import dataclass,asdict
from math import ceil,sqrt,isfinite
from statistics import mean
from hashlib import sha256
import json
import psycopg
from psycopg.types.json import Jsonb

VERSION='two-seasons-v1'
MIN_HISTORY=20
ALPHA=.3


@dataclass(frozen=True)
class Observation:
    period:int
    value:float|None
    sample:int
    independent:int


def construct(rows, min_sample=30,min_groups=5):
    """Period 2*y means SS, 2*y+1 FW. Do not interpolate or compress gaps."""
    by_period={}
    for r in rows:
        if r.period in by_period or r.sample<0 or r.independent<0 or (r.value is not None and
            (not isfinite(r.value) or not 0<=r.value<=1)):
            raise ValueError('Invalid or duplicate observation')
        by_period[r.period]=r.value if r.independent>=min_groups and r.sample>=min_sample else None
    if not by_period:return []
    if max(by_period)-min(by_period)>500:raise ValueError('Window too long')
    return [by_period.get(p) for p in range(min(by_period),max(by_period)+1)]


def predict(train,method,horizon):
    if method=='seasonal-naive':return train[-2+(horizon-1)%2]
    if method!='simple-exponential':raise ValueError('Unknown baseline')
    level=train[0]
    for val in train[1:]:
        level=ALPHA*val+(1-ALPHA)*level
    return level


def width(errors):
    # Finite sample 80% empirical absolute-error radius.
    return sorted(errors)[min(len(errors),ceil(.8*(len(errors)+1)))-1]


def backtest(values,method,horizon=1):
    if horizon not in range(1,5):raise ValueError('Horizon must be 1-4 seasons')
    if len(values)<MIN_HISTORY or None in values:return None
    folds=[]
    for origin in range(8,len(values)-horizon+1):
        estimate=predict(values[:origin],method,horizon)
        # Only use residuals whose targets have been observed at this origin.
        prior=[f['error'] for f in folds if f['target']<origin]
        target=origin+horizon-1
        err=abs(estimate-values[target])
        folds.append(dict(origin=origin,target=target,estimate=estimate,error=err,
                          radius=width(prior) if len(prior)>=4 else None))
    errors=[f['error'] for f in folds]
    intervals=[f for f in folds if f['radius'] is not None]
    forecast=predict(values,method,horizon)
    radius=width(errors)
    return dict(version=VERSION,method=method,horizon=horizon,mae=mean(errors),
                rmse=sqrt(mean(e**2 for e in errors)),folds=folds,
                intervalCoverage=mean(f['error']<=f['radius'] for f in intervals) if intervals else None,
                estimate=forecast,interval=[max(0,forecast-radius),min(1,forecast+radius)])


def snapshot(db,signal,instrument,version,rows):
    data=[asdict(r) for r in sorted(rows,key=lambda r:r.period)]
    construct(rows)
    key=sha256(json.dumps([signal,instrument,version,VERSION,data],sort_keys=True).encode()).hexdigest()
    db.execute("INSERT INTO signal_snapshots(fingerprint,signal,instrument,source_version,policy_version,observations) VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT DO NOTHING",
               (key,signal,instrument,version,VERSION,Jsonb(data)))
    return key


def collect(db):
    from process import PROMPTS,CLASSIFIER
    # Each represented house gets one vote. Exclude institutions and unlabeled images.
    periods="""SELECT e.year*2+(e.season='fall-winter')::int AS period, r.house_key, e.id, e.scheduled
        FROM edition_index e JOIN runway_editions r ON r.collection_id=e.id
        WHERE e.season IN ('spring-summer','fall-winter') AND r.house_key IS NOT NULL"""
    calendar=db.execute(f"""WITH ed AS ({periods}) SELECT period,
        count(scheduled)::float/count(*),count(*),count(distinct house_key) FROM ed GROUP BY period""")
    snapshot(db,'calendar-completeness','scheduled-date','edition_index-v1',[Observation(*r) for r in calendar])
    counts=[]
    for dim,terms in PROMPTS.items():
        for term in terms:
            query=f"""WITH ed AS ({periods}), houses AS (
                SELECT e.period,e.house_key,count(a.key) AS n,
                avg((a.label=%s)::int) AS rate
                FROM ed e LEFT JOIN dna_pictures p ON e.id=p.collection_id
                LEFT JOIN current_predictions a ON a.key=p.key AND a.dimension=%s AND a.model=%s AND a.confidence='candidate'
                GROUP BY 1,2)
                SELECT period,avg(rate)::float,sum(n)::int,count(rate) FROM houses GROUP BY period"""
            rows=[Observation(*r) for r in db.execute(query,(term,dim,CLASSIFIER))]
            snapshot(db,'runway-photo-share',dim+'.'+term,CLASSIFIER,rows)
            counts.append(sum(x is not None for x in construct(rows)))
    return dict(instruments=len(counts),maxEligibleSeasons=max(counts),minimum=MIN_HISTORY,published=False)


if __name__=='__main__':
    with psycopg.connect() as db:
        db.execute('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ')
        print(collect(db))
