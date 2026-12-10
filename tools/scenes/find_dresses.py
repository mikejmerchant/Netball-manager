"""Step 1 of making a scene's kit maps: find every dress in the picture.

Run in a working folder holding the picture as src.jpg:
    python3 find_dresses.py      -> masks.npz (one mask per girl), masks.png (to check)

Every pixel is sorted by colour (the kit's red, navy and white, and the
purple of their blurred edges), then each girl's dress is grown from a core
area well inside it, within a box round her, stopping at the black outline.
The bibs are cut out, so their letters stay as painted.

The settings below (P: box and cores per girl, BIBS) are for the league
title picture. A new picture needs its own, read off masks.png. Needs numpy
and Pillow. See README.md.
"""
from PIL import Image, ImageDraw
import numpy as np
from collections import deque
im=np.asarray(Image.open('src.jpg').convert('RGB')).astype(np.int32)
R,G,B=im[...,0],im[...,1],im[...,2]
mx=im.max(-1); mn=im.min(-1)
skin=(R>G+20)&(G>B+18)
red=(R>90)&(R-G>55)&(np.abs(G-B)<45)&~skin
navy=(B>45)&(B-R>15)&(R<120)&(G<130)&(mx<180)
purple=(R>55)&(R<150)&(B>G+12)&(R>G+8)&(mx<170)
white=(mn>175)&(mx-mn<50)
kit=red|navy|white|purple
BIBS={'GD':(275,1155,385,1265),'GS':(798,1210,920,1330),'WA':(1265,1215,1365,1300),'C':(1455,1200,1550,1310),'GA':(1025,1230,1140,1355),'WD':(565,1265,655,1340)}
bib=np.zeros(kit.shape,bool)
for x0,y0,x1,y1 in BIBS.values(): bib[y0:y1,x0:x1]=True
kit=kit & ~(bib & ~red)
H,W=R.shape

P={ # bbox, cores
 'GD':((180,1060,430,1510),[(250,1150,370,1450)]),
 'WD':((560,1150,690,1560),[(580,1420,650,1530),(580,1345,640,1390),(575,1185,645,1255)]),
 'GS':((695,1110,945,1610),[(760,1300,900,1580)]),
 'GA':((985,1130,1240,1640),[(1040,1440,1200,1600),(1050,1350,1180,1420)]),
 'WA':((1215,1130,1415,1540),[(1270,1390,1380,1500),(1270,1300,1380,1360)]),
 'C': ((1395,1100,1630,1550),[(1450,1400,1600,1520),(1470,1300,1560,1370),(1480,1150,1550,1195)]),
}
def fill(bbox,cores):
    x0,y0,x1,y1=bbox
    allowed=np.zeros((H,W),bool); allowed[y0:y1,x0:x1]=kit[y0:y1,x0:x1]
    m=np.zeros((H,W),bool); q=deque()
    for a0,b0,a1,b1 in cores:
        ys,xs=np.nonzero(allowed[b0:b1,a0:a1])
        for y,x in zip(ys+b0,xs+a0): m[y,x]=True; q.append((x,y))
    while q:
        x,y=q.popleft()
        for dx,dy in ((1,0),(-1,0),(0,1),(0,-1)):
            a,b=x+dx,y+dy
            if allowed[b,a] and not m[b,a]:
                m[b,a]=True; q.append((a,b))
    return m
masks={}
for k,(bb,cores) in P.items():
    m=fill(bb,cores); masks[k]=m
    ys,xs=np.nonzero(m); print(k, m.sum(), 'x',xs.min(),xs.max(),'y',ys.min(),ys.max())
np.savez('masks.npz',**masks)
cols={'GD':(255,0,0),'WD':(0,255,0),'GS':(0,0,255),'GA':(255,255,0),'WA':(255,0,255),'C':(0,255,255)}
ov=(im*0.35).astype(np.uint8)
for k,m in masks.items(): ov[m]=cols[k]
Image.fromarray(ov).crop((150,1050,1650,1660)).save('masks.png')
