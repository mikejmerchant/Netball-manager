"""Step 2 of making a scene's kit maps: the UV map and the shading map.

Run after find_dresses.py, in the same folder:
    python3 make_uv.py           -> uv.png and shade.png

For each girl, every row of her bodice is laid across the bodice of the flat
dress (kitdesign.js, rows 0-10) and every row of her skirt across its skirt
(rows 11-24), so a tilted or jumping girl still wears it the right way up.
WAIST is the row of each girl's waistband, where bodice meets skirt.

White in the bodice and at the waistband is the picture's trim; white on a
skirt is a painted stripe and takes the fabric. The shading is how light each
pixel is against the typical lightness of the colour it was painted in.
The maps' format is described at the top of src/scene.js.
"""
import numpy as np
from PIL import Image
im=np.asarray(Image.open('src.jpg').convert('RGB')).astype(np.float64)
H,W,_=im.shape
mn=im.min(-1); mx=im.max(-1)
white=(mn>175)&(mx-mn<50)
Y=0.299*im[...,0]+0.587*im[...,1]+0.114*im[...,2]
M=np.load('masks.npz')
Rr,Gg,Bb=im[...,0],im[...,1],im[...,2]
skin=(Rr>Gg+20)&(Gg>Bb+18)
def others(k):
    o=np.zeros((H,W),bool)
    for j in M.files:
        if j!=k: o|=M[j]
    return o
WAIST={'GD':1345,'WD':1414,'GS':1423,'GA':1442,'WA':1384,'C':1392}
HEM_Y=24; TOP_END=9; SKIRT_START=11
def span(row):  # kitdesign.js span() for a dress (rows 0..24)
    if row<=TOP_END: return (11,20)
    if row<SKIRT_START: return (12,19)
    t=round(((row-SKIRT_START)*3)/(HEM_Y-SKIRT_START)); l=12-t; return (l,31-l)
U=np.zeros((H,W)); V=np.zeros((H,W)); KIND=np.zeros((H,W),np.uint8)
allm=np.zeros((H,W),bool)
for k in M.files:
    m=M[k].copy()
    # close pinholes: a pixel with 3+ masked neighbours joins
    for _ in range(2):
        n=np.zeros((H,W),int)
        n[1:,:]+=m[:-1,:]; n[:-1,:]+=m[1:,:]; n[:,1:]+=m[:,:-1]; n[:,:-1]+=m[:,1:]
        m|=(n>=3)&(mx>=45)
    # the blurred edge between the old kit and its outline: up to 2px, never
    # across the outline itself, never into skin or another girl's dress
    fringe=(mx>=40)&~skin&((Rr>Gg+15)|(Bb>Rr+10))&~others(k)
    for _ in range(2):
        n=np.zeros((H,W),bool)
        n[1:,:]|=m[:-1,:]; n[:-1,:]|=m[1:,:]; n[:,1:]|=m[:,:-1]; n[:,:-1]|=m[:,1:]
        m|=n&fringe
    ys=np.nonzero(m.any(1))[0]; top,bot=ys.min(),ys.max(); waist=WAIST[k]
    L=np.full(H,-1); R=np.full(H,-1)
    for y in ys:
        xs=np.nonzero(m[y])[0]; L[y]=xs.min(); R[y]=xs.max()
    # smooth the edges a little so a hand or the ball in front narrows it less
    Ls=L.copy(); Rs=R.copy()
    for y in ys:
        lo,hi=max(top,y-12),min(bot,y+12)
        Ls[y]=L[lo:hi+1][L[lo:hi+1]>=0].min(); Rs[y]=R[lo:hi+1].max()
    for y in ys:
        if y<waist: row=(y-top)/max(1,waist-top)*11      # rows 0..10, waist included
        else: row=11+(y-waist)/max(1,bot-waist+1)*14      # rows 11..24
        r=min(24,int(row)); a,b=span(r)
        xs=np.nonzero(m[y])[0]
        t=(xs-Ls[y]+0.5)/max(1,Rs[y]-Ls[y]+1)
        U[y,xs]=a+np.clip(t,0,0.999)*(b-a+1)
        V[y,xs]=1+row                                      # dressPixels draws row r at y=r+1
        isTrim=white[y,xs] & ((y<waist+8))                 # neck, armholes, waistband
        KIND[y,xs]=np.where(isTrim,2,1)
    allm|=m
# shading: lightness against the typical lightness of the original colour there
R_,G_,B_=im[...,0],im[...,1],im[...,2]
redish=(R_-G_>40)
ref=np.where(KIND==2, np.median(Y[KIND==2]), np.where(redish, np.median(Y[(KIND==1)&redish]), np.median(Y[(KIND==1)&~redish&~white])))
shade=np.where(white&(KIND==1), 1.0, Y/ref)   # white stripes on skirts take the fabric as it is
shade=np.clip(shade,0.3,1.9)
uv=np.zeros((H,W,3),np.uint8)
uv[...,0]=np.clip(U*8,0,255).astype(np.uint8)
uv[...,1]=np.clip(V*8,0,255).astype(np.uint8)
uv[...,2]=KIND*100
Image.fromarray(uv).save('uv.png', optimize=True)
Image.fromarray((np.where(KIND>0,shade,0)*128).clip(0,255).astype(np.uint8)).save('shade.png', optimize=True)
print('kit pixels', (KIND>0).sum(), 'trim', (KIND==2).sum())
