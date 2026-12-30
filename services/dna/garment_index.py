"""Incremental semantic garment embeddings. Masks and crops remain in memory."""
import os
import psycopg
from psycopg.types.json import Jsonb
from index_archive import Clip,version
from ranking import normalize
from scanner import REV,decode,regions,segment,crop,png,attributes

SPACE=version()+'/segformer-'+REV+'/square336-v1/traits-v1.2'


def refresh_regions(db,encoder):
    if not os.getenv('DNA_PARSER'):
        return 0
    processed=0
    while True:
        with db.transaction():
            row=db.execute("""SELECT p.digest,b.content FROM derivative_inputs p
                JOIN image_blobs b ON b.sha256=p.digest
                WHERE NOT EXISTS(SELECT 1 FROM region_runs r WHERE r.digest=p.digest AND r.space=%s)
                ORDER BY p.key LIMIT 1""",(SPACE,)).fetchone()
            if not row: break
            digest,data=row
            image=decode(bytes(data),archive=True)
            image.thumbnail((768,768))
            parts=regions(*segment(image))
            features=[]
            for name,mask,_ in parts:
                vec=normalize([encoder(png(crop(image,mask)))])[0]
                features.append((digest,SPACE,name,float(mask.mean()),Jsonb(attributes(vec)),vec.tolist()))
            inserted=db.execute("""INSERT INTO region_runs(digest,space)
                SELECT %s,%s WHERE EXISTS(SELECT 1 FROM derivative_inputs WHERE digest=%s)
                ON CONFLICT DO NOTHING RETURNING digest""",(digest,SPACE,digest)).fetchone()
            if inserted:
                with db.cursor() as cur:
                    cur.executemany('INSERT INTO garment_features VALUES (%s,%s,%s,%s,%s,%s)',features)
                processed+=1
    return processed


if __name__=='__main__':
    with psycopg.connect(autocommit=True) as db:
        if not db.execute('SELECT pg_try_advisory_lock(4637273)').fetchone()[0]:
            raise RuntimeError('Archive worker busy')
        print('Newly analyzed',refresh_regions(db,Clip()))
