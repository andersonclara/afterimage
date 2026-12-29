"""Hand-reviewed local runway subset. Refuse mismatched records. No image output."""
import io
from time import perf_counter
import numpy as np
import psycopg
from PIL import Image,ImageDraw
from index_archive import Clip
from scanner import regions,segment,crop,png
from ranking import normalize

# Coarse visible garment polygons on a normalized 250 x 300 reference.
# Key 3 targets the yellow skirt, 10 the patterned jacket excluding its neckline.
OUTLINES={
 1: ('dress',[(86,116),(149,112),(152,174),(137,289),(88,285),(70,250),(93,180)]),
 3: ('skirt',[(112,121),(149,119),(155,148),(147,188),(185,252),(171,284),(3,289),(24,279),(59,242),(104,200),(114,177),(103,146)]),
 8: ('dress',[(89,86),(130,81),(135,115),(129,123),(140,149),(133,180),(151,261),(61,266),(91,188),(87,143),(92,124)]),
 10: ('upper garment',[(0,144),(82,100),(121,281),(143,98),(238,128),(249,192),(249,299),(0,299)]),
 11: ('dress',[(84,62),(147,62),(155,76),(162,145),(149,146),(135,105),(151,205),(150,246),(190,273),(133,292),(112,279),(84,281),(74,261),(99,259),(83,163),(86,99),(79,143),(63,141),(71,76)])}
# Reviewed visual criterion: prominent floor-length flared or trailing lower silhouette.
LONG={1,3,5,8,11}
if __name__=='__main__':
    with psycopg.connect() as db:
        db.read_only=True
        rows=dict(db.execute('SELECT key,content FROM dna_pictures JOIN image_blobs ON digest=sha256 WHERE key BETWEEN 1 AND 11'))
        import hashlib
        expected="843685289f99 fc3e023a7c1f 2d9416bbcfc9 f320aa0bfad7 d82550f3acf1 8f9d248bf112 41e6efd9ad2b b8db7a0c7bf8 1c89c7e2aaa1 bb15d612610c b3d975f2ba7f"
        if ' '.join(hashlib.sha256(bytes(rows[k])).hexdigest()[:12] for k in sorted(rows))!=expected:
            raise ValueError('Use the reviewed pilot only')
    clip=Clip()
    gallery=normalize([clip(rows[k]) for k in range(1,12)])
    t=perf_counter()
    fashion=normalize([segment(Image.open(io.BytesIO(rows[k])).convert('RGB'),descriptor=True)
                       for k in range(1,12)])
    print("SegFormer pooled descriptor seconds",round(perf_counter()-t,3))
    for k in sorted(LONG):
        for name,matrix in (("CLIP",gallery),("SegFormer",fashion)):
            top=[int(i+1) for i in np.argsort(-(matrix@matrix[k-1])) if i!=k-1][:3]
            print(k,name,top,len(set(top)&LONG))
    for k,(label,polygon) in OUTLINES.items():
        im=Image.open(io.BytesIO(rows[k])).convert('RGB')
        im.thumbnail((768,768))
        truth=Image.new('1',(250,300))
        ImageDraw.Draw(truth).polygon(polygon,fill=1)
        target=np.asarray(truth.resize(im.size,Image.Resampling.NEAREST))
        t=perf_counter()
        parts=regions(*segment(im))
        latency=perf_counter()-t
        candidates=[m for name,m,_ in parts if name==label]
        mask=candidates[0] if candidates else np.zeros_like(target)
        iou=(mask & target).sum()/(mask | target).sum()
        print(k,label,[p[0] for p in parts],round(iou,3),round(latency,3),flush=True)
        if k in LONG:
            for method,vec in [('whole',gallery[k-1]),('masked',normalize([clip(png(crop(im,mask)))])[0] if candidates else None)]:
                if vec is None:
                    print(method,'abstain')
                    continue
                hits=[int(i+1) for i in np.argsort(-(gallery@vec)) if i!=k-1][:3]
                print(method,hits,len(set(hits)&LONG),flush=True)
