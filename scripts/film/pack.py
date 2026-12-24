"""Turns the drawn things into the pictures the site loads. Run after layers.py: python3 pack.py <site folder>"""
import sys,os
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
here=os.path.dirname(os.path.abspath(__file__))+'/ly/'; out=sys.argv[1]+'/public/film/'; os.makedirs(out,exist_ok=True)
TINT=(92,106,112); STRENGTH=.86          # what a shadow looks like on this desk
def save(im,name,q=80):
    name=name.replace('clip','binder')        # clip.webp is the still picture on the price card
    im.save(out+name+'.webp',quality=q,method=6,alpha_quality=88); print(name,im.size,os.path.getsize(out+name+'.webp')//1024,'KB')
def shade(a): a=np.clip(a,0,255); return Image.fromarray(np.dstack([np.full_like(a,c) for c in TINT]+[a*STRENGTH]).astype('uint8'),'RGBA')
for n in ('floor','floor-p'):
    if os.path.exists(here+n+'.png'): save(Image.open(here+n+'.png').convert('RGB').filter(ImageFilter.GaussianBlur(1)),n,72)
def black(im):                           # straight from above the clip mirrors the lamp; from the visitor's side it is black
    a=np.asarray(im).astype(float); m=a[...,:3].max(-1); k=np.interp(m,[0,95,150],[.30,.30,1]); g=a[...,:3].mean(-1)*k
    a[...,:3]=np.where((m<150)[...,None],g[...,None]+6,a[...,:3]); return Image.fromarray(np.clip(a,0,255).astype('uint8'),'RGBA')
for n in ('hero','old','new','slip','clip','pen','tab','card','back'):
    if os.path.exists(here+n+'.png'): m=Image.open(here+n+'.png'); save(black(m) if n=='clip' else m,n,84)
for n in ('hero','old','new','slip','clip','pen','tab','card'):
    f=here+n+'-s.png'
    if os.path.exists(f): a=np.asarray(Image.open(f))[...,3].astype(float); save(shade((a-6)*1.03),n+'-s',60)
if os.path.exists(here+'cards.png'):
    c=Image.open(here+'cards.png'); P=380; w,h=round(1.16*P),round(.877*P); sheet=Image.new('RGBA',(3*w,4*h))
    for k in range(12):
        x=(1.8+(k%3-1)*1.2)*P-w/2; y=(1.8-(1.5-k//3)*.9)*P-h/2; sheet.paste(c.crop((round(x),round(y),round(x)+w,round(y)+h)),((k%3)*w,(k//3)*h))
    save(sheet,'cards',80)
# the soft shadow of something held above the desk: box plus .2 of room all round
def soft(name,w,h,pad,blur,ppu=80):
    W,H=w+2*pad,h+2*pad; m=Image.new('L',(round(W*ppu),round(H*ppu))); ImageDraw.Draw(m).rectangle((pad*ppu,pad*ppu,(pad+w)*ppu,(pad+h)*ppu),fill=215)
    save(shade(np.asarray(m.filter(ImageFilter.GaussianBlur(blur*ppu))).astype(float)),name,60)
soft('soft',2.1,2.97,.45,.10); soft('soft-card',1,.717,.28,.055)
