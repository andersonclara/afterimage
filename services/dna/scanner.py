"""Transient single-outfit parsing. No user data in the model caches."""
import base64
from functools import lru_cache
import hashlib
import io
import os
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps
from ranking import normalize
from process import PROMPTS, classify

REV = '7142c7f9d2be9ee39a47bd2091ad9d5fbe61bb1b'
SHA = 'aba74f4d77ca8f45e04b17cb170f4b13f02fa6259ecbf2d6d47743f6df4feec7'
CLASSES = {1:'hat', 3:'sunglasses', 4:'upper garment', 5:'skirt', 6:'trousers',
           7:'dress', 8:'belt', 9:'footwear', 16:'bag', 17:'scarf'}
EXTRA = {'pattern':['solid color','striped','floral','checked','animal print'],
         'appearance':['velvet-like','denim-like','leather-like','satin-like','lace-like'],
         'aesthetic':['minimalist','romantic','avant-garde','sporty']}


MULTI = {
  "garment": [
    "blazer",
    "coat",
    "jacket",
    "blouse",
    "jumpsuit",
    "shorts",
    "boots",
    "gown"
  ],
  "shape": [
    "A-line",
    "mermaid",
    "balloon",
    "empire waist",
    "column"
  ],
  "motif": [
    "polka dot",
    "geometric",
    "paisley",
    "tartan"
  ],
  "surface": [
    "sheer",
    "knit-like",
    "metallic",
    "suede-like"
  ],
  "detail": [
    "cutout",
    "asymmetric hem",
    "puffed sleeves",
    "ruffles",
    "corset bodice"
  ],
  "embellishment": [
    "sequins",
    "beadwork",
    "fringe",
    "embroidery"
  ],
  "accessory": [
    "necklace",
    "gloves",
    "earrings",
    "headpiece"
  ],
  "styling": [
    "bohemian",
    "gothic",
    "utilitarian",
    "preppy"
  ]
}


def decode(data,archive=False):
    if (not archive and len(data)>4_000_000) or not data.startswith((b'\xff\xd8\xff', b'\x89PNG\r\n\x1a\n')):
        raise ValueError('Expected JPEG or PNG')
    with Image.open(io.BytesIO(data)) as im:
        if im.format not in ('JPEG','PNG') or im.width * im.height > (40_000_000 if archive else 12_000_000) or getattr(im,'is_animated',False):
            raise ValueError('Unsupported image')
        rgb = ImageOps.exif_transpose(im).convert('RGB')
        rgb.info.clear()
        return rgb


@lru_cache(maxsize=1)
def parser():
    folder = Path(os.environ['DNA_PARSER'])
    if hashlib.sha256((folder/'model.safetensors').read_bytes()).hexdigest()!=SHA:
        raise RuntimeError('Unverified parser weights')
    from transformers import SegformerForSemanticSegmentation
    return SegformerForSemanticSegmentation.from_pretrained(folder,local_files_only=True,use_safetensors=True).cpu().eval()


def segment(image, *, descriptor=False):
    import torch
    with torch.inference_mode():
        arr = np.asarray(image.resize((512,512),Image.Resampling.BILINEAR),dtype=np.float32)/255
        arr = (arr-[.485,.456,.406])/[.229,.224,.225]
        output = parser()(pixel_values=torch.tensor(arr.transpose(2,0,1)[None],dtype=torch.float32),
                          output_hidden_states=descriptor)
        if descriptor:
            # Experimental global descriptor from a clothing-specific encoder.
            return output.hidden_states[-1][0].mean(dim=(1,2)).numpy()
        logits = output.logits
        logits = torch.nn.functional.interpolate(logits,size=(image.height,image.width),mode='bilinear',align_corners=False)
        certainty,labels = logits.softmax(1)[0].max(0)
        return labels.numpy(),certainty.numpy()


def regions(labels,certainty):
    labels = labels.copy()
    labels[labels==10]=9
    parts=[]
    for code,name in CLASSES.items():
        mask = labels==code
        if mask.mean()<.006 or certainty[mask].mean()<.5:
            continue
        parts.append((name,mask,float(certainty[mask].mean())))
    return sorted(parts,key=lambda p:-p[1].sum())[:5]


def crop(image,mask):
    alpha = Image.fromarray(mask.astype('uint8')*255)
    part = Image.composite(image,Image.new('RGB',image.size,(128,128,128)),alpha).crop(alpha.getbbox())
    # Square padding keeps sleeve and hem pixels inside CLIP's center crop.
    return ImageOps.pad(part,(336,336),color=(128,128,128))


def palette(image,mask):
    pixels=np.asarray(image)[mask]
    sample=Image.fromarray(pixels[::max(1,len(pixels)//12000)].reshape(-1,1,3)).quantize(colors=4)
    colors=sample.getpalette()
    return ['#%02X%02X%02X'%tuple(colors[3*i:3*i+3]) for _,i in sorted(sample.getcolors(),reverse=True)]


def png(image):
    out=io.BytesIO()
    image.save(out,'PNG')
    return out.getvalue()


@lru_cache(maxsize=1)
def prompts():
    from transformers import CLIPTextModelWithProjection, CLIPTokenizer
    from index_archive import MODEL,REVISION
    import torch
    vocab=PROMPTS | EXTRA
    tokenizer=CLIPTokenizer.from_pretrained(MODEL,revision=REVISION,local_files_only=True)
    model=CLIPTextModelWithProjection.from_pretrained(MODEL,revision=REVISION,local_files_only=True,use_safetensors=False).eval()
    with torch.inference_mode():
        matrices={k:normalize(model(**tokenizer([f'a photograph of a {w} garment' for w in words],
                      return_tensors='pt',padding=True)).text_embeds.numpy()) for k,words in vocab.items()}
        for dim,words in MULTI.items():
            texts=[f'a photograph of an outfit {prefix} {word}' for word in words for prefix in ('featuring','without')]
            matrices[dim]=normalize(model(**tokenizer(texts,return_tensors='pt',padding=True)).text_embeds.numpy())
        return matrices


def multilabel(dim,scores):
    # Independent paired prompt contrasts are exploratory. No softmax probabilities.
    pairs=scores.reshape(-1,2)
    hits=[(yes-no,w) for w,(yes,no) in zip(MULTI[dim],pairs) if yes>=.20 and yes-no>=.025]
    return ', '.join(w for _,w in sorted(hits,reverse=True)[:3]) or None


def attributes(vector):
    result=[]
    for dim,matrix in prompts().items():
        if dim in MULTI:
            label=multilabel(dim,matrix @ vector)
            result.append(dict(dimension=dim,label=label,state='uncertain' if label else 'unknown'))
            continue
        i,_,state=classify(matrix @ vector)
        result.append(dict(dimension=dim,label=(PROMPTS|EXTRA)[dim][i] if state!='unknown' else None,state=state))
    return result


def scan(image,encode,match):
    image.thumbnail((768,768))
    available=bool(os.getenv('DNA_PARSER'))
    parts=regions(*segment(image)) if available else []
    views=[]
    for name,mask,score in [('Whole outfit',np.ones((image.height,image.width),bool),None),*parts]:
        vector=normalize([encode(png(image if score is None else crop(image,mask)))])[0]
        alpha=Image.fromarray(mask.astype('uint8')*255)
        overlay=Image.new('RGBA',image.size,(165,201,184,255))
        overlay.putalpha(alpha)
        encoded=None if score is None else base64.b64encode(png(overlay)).decode()
        from garment_index import SPACE
        views.append(dict(name=name,mask=encoded,score=score,colors=palette(image,mask),
                          space=SPACE,vector=vector.tolist() if score is not None else None,
                          attributes=attributes(vector),matches=match(vector)))
    return dict(parser=REV if available else None,views=views)
