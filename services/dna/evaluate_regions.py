"""Reviewed semantic presence and silhouette retrieval. Requires local pilot data."""
from time import perf_counter
import os
import hashlib
import io
import numpy as np
import psycopg
from PIL import Image, ImageDraw
from evaluate_scanner import OUTLINES, LONG
from scanner import segment, regions, crop, png, attributes
from index_archive import Clip
from ranking import normalize

# Only visible primary subjects. Shoes with very little visible area are excluded.
# Separate garments cannot always be resolved from a photo. Shorts map to trousers.
TRUTH = [
    'dress,hat','dress,footwear','upper garment,skirt','upper garment,trousers,footwear',
    'dress','dress,footwear','dress,hat','dress,belt','upper garment,trousers',
    'upper garment','dress','dress,footwear','upper garment,trousers,footwear',
    'upper garment,trousers,bag','upper garment,skirt,belt,footwear']
COLORS={1:'blue',3:'yellow',4:'blue',5:'white',6:'pink',7:'blue',11:'black',13:'black',14:'black'}
EXTRA={
 12:('dress',312,[(94,56),(115,96),(134,55),(139,98),(130,102),(146,168),(89,179),(86,127),(99,100),(90,84)]),
 13:('upper garment',312,[(89,61),(140,52),(151,66),(160,176),(148,177),(139,113),(106,110),(103,78),(140,87),(134,76),(102,72),(100,112),(90,175),(77,170)]),
 14:('upper garment',374,[(91,51),(73,71),(78,185),(90,185),(95,144),(98,211),(159,214),(147,140),(157,173),(165,161),(158,74),(135,55),(116,110)]),
 15:('skirt',312,[(91,115),(143,119),(140,181),(127,257),(69,249),(80,205)])}
EXPECTED='843685289f99 fc3e023a7c1f 2d9416bbcfc9 f320aa0bfad7 d82550f3acf1 8f9d248bf112 41e6efd9ad2b b8db7a0c7bf8 1c89c7e2aaa1 bb15d612610c b3d975f2ba7f 6c4306a36f10 e14205511f68 17d5cb36b46e 7da91a9507aa'


def peak_mb():
    if os.name=='nt':
        import ctypes as c
        values=(c.c_size_t*12)()
        if not c.windll.psapi.GetProcessMemoryInfo(c.c_void_p(-1),c.byref(values),c.sizeof(values)):
            raise c.WinError()
        return values[1]/1048576
    import resource
    return resource.getrusage(resource.RUSAGE_SELF).ru_maxrss/1024


# Private CC BY 2.0 thumbnails only, see docs/intelligence-review.md for credits.
STREET={
 76844748:('upper garment,trousers','upper garment',[(102,92),(113,87),(131,87),(140,103),(134,105),(134,124),(111,124),(108,106),(102,105)]),
 85722876:('upper garment,trousers','upper garment',[(101,118),(130,65),(153,70),(170,101),(178,82),(199,94),(178,128),(150,127),(146,149),(102,158)]),
 95451509:('upper garment,trousers,bag','bag',[(110,117),(154,106),(163,158),(121,168)]),
 146674466:('upper garment,dress,footwear,bag,sunglasses','bag',[(165,232),(184,224),(197,266),(165,268)]),
 146674479:('upper garment,trousers,belt','trousers',[(90,268),(146,282),(181,270),(186,320),(171,375),(136,375),(104,321)])}


if __name__=='__main__':
    with psycopg.connect() as db:
        db.read_only=True
        rows=dict(db.execute('SELECT key,content FROM derivative_inputs JOIN image_blobs ON digest=sha256 WHERE key BETWEEN 1 AND 15'))
    assert ' '.join(hashlib.sha256(bytes(rows[k])).hexdigest()[:12] for k in sorted(rows))==EXPECTED
    clip=Clip()
    whole=normalize([clip(rows[k]) for k in range(1,16)])
    masked={}
    overlaps=[]
    timings=[]
    tp=fp=fn=answered=correct=0
    for k in sorted(rows):
        im=Image.open(io.BytesIO(rows[k])).convert('RGB')
        im.thumbnail((768,768))
        start=perf_counter()
        parts=regions(*segment(im))
        timings.append(perf_counter()-start)
        expected=set(TRUTH[k-1].split(','))
        actual={n:m for n,m,_ in parts}
        tp+=len(expected & actual.keys())
        fp+=len(actual.keys()-expected)
        fn+=len(expected-actual.keys())
        if parts:
            masked[k]=normalize([clip(png(crop(im,parts[0][1])))])[0]
        if k in COLORS:
            col=next(a for a in attributes(whole[k-1]) if a['dimension']=='color')
            if col['state']=='candidate':
                answered+=1
                correct+=int(col['label']==COLORS[k])
        if k in OUTLINES or k in EXTRA:
            if k in OUTLINES:
                label,polygon=OUTLINES[k]
                height=300
            else: label,height,polygon=EXTRA[k]
            truth=Image.new('1',(250,height))
            ImageDraw.Draw(truth).polygon(polygon,fill=1)
            target=np.asarray(truth.resize(im.size,Image.Resampling.NEAREST))
            mask=actual.get(label,np.zeros_like(target))
            overlaps.append(round(float((mask & target).sum()/(mask | target).sum()),3))
        print(k,sorted(actual),flush=True)
    print('TP FP FN',tp,fp,fn,'color correct/answered/total',correct,answered,len(COLORS))
    print('IoU',overlaps,np.mean(overlaps),'median parser seconds',np.median(timings),'peak MiB',peak_mb())
    for name,gallery in [('whole',dict(enumerate(whole,1))),('region',masked)]:
        results=[]
        for k in sorted(LONG & masked.keys()):
            hits=sorted((j for j in gallery if j!=k),key=lambda j:-float(gallery[j]@masked[k]))[:3]
            results.append(len(LONG.intersection(hits)))
        print(name,results,sum(results),3*len(results))

    if os.getenv('STREET_REVIEW'):
        from pathlib import Path
        counts=[0,0,0]
        scores=[]
        for k,(categories,name,poly) in STREET.items():
            image=Image.open(Path(os.environ['STREET_REVIEW'])/f'{k}.jpg').convert('RGB')
            truth=Image.new('1',image.size)
            ImageDraw.Draw(truth).polygon(poly,fill=1)
            target=np.asarray(truth)
            actual={n:m for n,m,_ in regions(*segment(image))}
            mask=actual.get(name,np.zeros_like(target))
            scores.append(float((mask&target).sum()/(mask|target).sum()))
            expected=set(categories.split(','))
            counts[0]+=len(expected&actual.keys())
            counts[1]+=len(actual.keys()-expected)
            counts[2]+=len(expected-actual.keys())
            print(k,sorted(actual),round(scores[-1],3))
        print('street TP FP FN',counts,'mean IoU',np.mean(scores),'peak MiB',peak_mb())
