"""Turns the drawn frames into the pictures the site loads. Run after film.py: python3 pack.py <site folder>"""
import sys,os,glob
import numpy as np
from PIL import Image
here=os.path.dirname(os.path.abspath(__file__)); out=sys.argv[1]+'/public/film'
P=sorted(set(float(x) for x in open(here+'/frames.txt').read().split(',')))
for src,dst in (('fd','d'),('fp','p')):
    os.makedirs(f'{out}/{dst}',exist_ok=True)
    for i,p in enumerate(P):
        f=f'{here}/{src}/{round(p*1000):05d}.png'
        if os.path.exists(f): Image.open(f).convert('RGB').save(f'{out}/{dst}/{i:03d}.webp',quality=62,method=5)
if os.path.exists(here+'/desk.png'): (lambda m: m.crop((0,int(m.height*.24),m.width,m.height)))(Image.open(here+'/desk.png').convert('RGB')).save(out+'/desk.webp',quality=70,method=6)
if os.path.exists(here+'/clip.png'):
    a=np.asarray(Image.open(here+'/clip.png').convert('RGBA')).astype(float)
    g=a[...,:3].mean(-1); g=np.clip((g-42)*1.2,8,255); al=np.clip((a[...,3]-34)*255/221,0,255)
    Image.fromarray(np.dstack([g,g,g,al]).astype('uint8')).save(out+'/clip.webp',quality=85,method=6)
for a,b in (('first-desk.png','first.webp'),('first-phone.png','first-phone.webp')):
    if os.path.exists(f'{here}/{a}'): Image.open(f'{here}/{a}').convert('RGB').save(f'{out}/{b}',quality=74,method=6)
