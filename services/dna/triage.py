"""Private Commons triage. Metadata ranking never grants image rights."""
import argparse
import base64
import html
import json
from pathlib import Path
import re
from urllib.parse import urlsplit
import psycopg
from review import validate, decide, thumbnail

PRIORITY = r'prada|miu miu|saint laurent|chanel|dior|balenciaga|loewe|margiela|mcqueen|schiaparelli|bottega veneta|gucci|rick owens|givenchy|gaultier|mugler|cavalli|kawakubo|versace'
SHOW = r'runway|catwalk|fashion show|fall[ /-]winter|spring[ /-]summer|défilé|couture|modenschau|sfilata'
OTHER = r'backstage|street style|red carpet|storefront|boutique|front row|afterparty|portrait|guests? at'


def classify(facts):
    text=' '.join(facts.get(k,'') for k in ('title','description','categories')).lower()
    text=re.sub(r'<[^>]+>',' ',html.unescape(text)).replace('_',' ')
    year=re.search(r'\b(?:199\d|20[0-2]\d)\b',facts.get('date','')+' '+text)
    kind='context' if re.search(OTHER,text) else 'runway lead' if re.search(SHOW,text) else 'unresolved'
    priority=bool(re.search(r'\b(?:'+PRIORITY+r')\b',text))
    return kind,priority,int(year[0]) if year else 0,text


def candidates(db,query='',license_name='',show_only=False,unique=False,screen=False):
    editions=db.execute('SELECT id,house,year,season FROM edition_index ORDER BY year DESC LIMIT 5000').fetchall()
    rows=db.execute("""WITH ranked AS (
        SELECT page_id,revision,facts,state,
        row_number() OVER (PARTITION BY coalesce(nullif(facts->>'sha1',''),page_id::text)
            ORDER BY CASE state WHEN 'published' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
            page_id,revision DESC) AS copy
        FROM photo_review WHERE state<>'rejected')
        SELECT page_id,revision,facts,copy FROM ranked WHERE state IN ('pending','failed')
        AND strpos(lower(facts::text),lower(%s))>0 AND (%s='' OR facts->>'license'=%s)
        ORDER BY page_id LIMIT 5000""",(query,license_name,license_name)).fetchall()
    out=[]
    for page,rev,facts,copy in rows:
        kind,priority,year,text=classify(facts)
        if (show_only and kind!='runway lead') or (unique and copy>1):
            continue
        try:
            validate(facts)
            passed=True
        except ValueError:
            passed=False
        if screen and not passed:
            continue
        hints=[dict(id=k,house=h,year=y,season=s) for k,h,y,s in editions
               if year and abs(year-y)<=1 and re.search(r'\b'+re.escape(h.lower())+r'\b',text)][:5]
        out.append(dict(page=page,revision=rev,title=facts['title'],license=facts['license'],
            revisionUrl=f'https://commons.wikimedia.org/wiki/Special:PermanentLink/{rev}',
            tag=kind,priority=priority,yearHint=year,duplicate=copy>1,metadataPass=passed,
            sha1=facts.get('sha1'),possibleEditions=hints))
    return sorted(out,key=lambda a:(a['duplicate'],a['tag']!='runway lead',not a['priority'],not a['metadataPass'],-a['yearHint']))


def evidence(url):
    u=urlsplit(url)
    if u.scheme!='https' or not u.hostname or u.username or u.password:
        raise ValueError('Require an HTTPS evidence URL')
    return url


def apply_batch(db,items,commit=False):
    if not isinstance(items,list) or not 1<=len(items)<=20:
        raise ValueError('Expected 1 to 20 individual decisions')
    with db.transaction(force_rollback=not commit):
        for row in items:
            action=row['action']
            if action not in ('approve','reject') or not row['reason'].strip():
                raise ValueError('Explicit decision and reason required')
            if action=='approve':
                if any(row.get(k) is not True for k in ('creatorVerified','subjectRights','storage','embedding','display','redistribution','eventVerified')):
                    raise ValueError('Incomplete independent review')
                for field in ('original','licenseEvidence','eventEvidence'):
                    evidence(row[field])
                facts=db.execute('SELECT facts FROM photo_review WHERE page_id=%s AND revision=%s FOR UPDATE',
                    (row['page'],row['revision'])).fetchone()
                if not facts or facts[0].get('sha1')!=row['sha1']:
                    raise ValueError('Record changed')
                if not db.execute('SELECT 1 FROM edition_index WHERE id=%s',(row['collection'],)).fetchone():
                    raise ValueError('Unknown edition')
            decide(db,row['page'],row['revision'],action=='approve',json.dumps(row),
                   row.get('collection'),row.get('author'),row.get('caption'))


def previews(db,grants,path):
    if not 1<=len(grants)<=12:
        raise ValueError('Maximum 12 previews')
    body=[]
    for item in grants:
        if item.get('privatePreviewAllowed') is not True:
            raise ValueError('No permission for a retained private preview')
        proof=evidence(item['previewEvidence'])
        page,rev=int(item['page']),int(item['revision'])
        facts=db.execute("SELECT facts FROM photo_review WHERE page_id=%s AND revision=%s AND state='pending'",(page,rev)).fetchone()[0]
        if facts['sha1']!=item['sha1']:
            raise ValueError('Hash changed')
        _,data=thumbnail(page,rev,facts,250)
        credit=html.escape(' / '.join([facts['title'],facts['artist'],facts['license'],facts.get('licenseUrl',''),proof]))
        body.append(f'<figure><img src="data:image/jpeg;base64,{base64.b64encode(data).decode()}"><figcaption>{page} / {rev} / {credit} / Wikimedia resize</figcaption></figure>')
    with path.open('x',encoding='utf8') as handle:
        handle.write("""<!doctype html><meta charset=utf-8><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><style>body{display:flex;flex-wrap:wrap;background:#193d38;color:white}figure{width:250px;overflow-wrap:anywhere}</style>"""+''.join(body))


if __name__=='__main__':
    cli=argparse.ArgumentParser()
    cli.add_argument('--find',default='')
    cli.add_argument('--license',default='')
    cli.add_argument('--runway',action='store_true')
    cli.add_argument('--unique',action='store_true')
    cli.add_argument('--screen',action='store_true')
    cli.add_argument('--page',type=int,default=1)
    cli.add_argument('--batch',type=Path)
    cli.add_argument('--apply',action='store_true')
    cli.add_argument('--previews',type=Path)
    cli.add_argument('--output',type=Path)
    args=cli.parse_args()
    with psycopg.connect(autocommit=True) as db:
        if args.batch:
            apply_batch(db,json.loads(args.batch.read_text(encoding='utf8')),args.apply)
            print('Applied' if args.apply else 'Validated, rolled back')
        elif args.previews:
            if not args.output or Path(__file__).resolve().parents[2] in args.output.resolve().parents:
                cli.error('Choose a fresh private output outside the repository')
            previews(db,json.loads(args.previews.read_text(encoding='utf8')),args.output)
        else:
            rows=candidates(db,args.find,args.license,args.runway,args.unique,args.screen)
            start=max(0,args.page-1)*20
            print(json.dumps(dict(count=len(rows),windowLimit=5000,items=rows[start:start+20]),indent=2))
