# Composites the recorded shots into the walkthrough: draws the cursor (motion blur,
# click rings), eases the camera in on the footage, crossfades the shots and wraps the
# last into the first for a clean loop. Encodes h264 High 4.0, 30fps, faststart.
# Usage: python3 scripts/walkthrough/composite.py <workDir> <out.mp4> [crf]
# Adapted from eventide-marketing/scripts/walkthrough/composite.py. Needs numpy, Pillow, ffmpeg.
import json, sys, subprocess, bisect, os, numpy as np
from PIL import Image, ImageDraw, ImageFilter
WD=sys.argv[1]; OUT=sys.argv[2]; CRF=sys.argv[3] if len(sys.argv)>3 else '27'
FPS=30; W,H=1280,800; XF=0.45; CF=0.30  # shot crossfade, cursor fade
SS=4
def sprite(scale=1.0):
    s=SS*scale; pts=[(3,2),(3,23),(8.6,18.2),(12.4,27),(16,25.4),(12.3,16.8),(20,16.6)]
    pad=8; cw,ch=int(26*scale+2*pad),int(32*scale+2*pad)
    big=Image.new('RGBA',(cw*SS,ch*SS),(0,0,0,0)); d=ImageDraw.Draw(big)
    P=[((x+pad)*s/scale*scale,(y+pad)*s) for x,y in pts]
    P=[(pad*SS+(x-3)*s+3*SS, pad*SS+(y-2)*s+2*SS) for x,y in pts]
    d.polygon(P,fill=(10,10,11,255)); 
    # inner white: shrink by outline width via a second polygon drawn with stroke
    d.line(P+[P[0]],fill=(10,10,11,255),width=int(3.2*SS),joint='curve')
    d.polygon(P,fill=(255,255,255,255))
    img=big.resize((cw,ch),Image.LANCZOS)
    a=np.array(img).astype(np.float32)
    sh=Image.fromarray(a[...,3].astype(np.uint8)).filter(ImageFilter.GaussianBlur(2.2))
    sh=np.array(sh).astype(np.float32)*.5
    sh=np.roll(sh,(2,0),(0,1))
    out=np.zeros_like(a); al=a[...,3]/255; sa=sh/255
    A=al+sa*(1-al); out[...,3]=A*255
    for c in range(3): out[...,c]=np.where(A>0,(a[...,c]*al)/np.maximum(A,1e-6),0)
    return out, pad  # hotspot at (pad+3*?,..)
SPR={}
def get_sprite(scale):
    k=round(scale,2)
    if k not in SPR: SPR[k]=sprite(k)
    return SPR[k]
def over(frame, x, y, scale=1.0, alpha=1.0):
    spr,pad=get_sprite(scale); h,w=spr.shape[:2]
    x0=int(round(x-3-pad)); y0=int(round(y-2-pad))
    fx0,fy0=max(0,x0),max(0,y0); fx1,fy1=min(W,x0+w),min(H,y0+h)
    if fx1<=fx0 or fy1<=fy0: return
    s=spr[fy0-y0:fy1-y0, fx0-x0:fx1-x0]; a=s[...,3:4]/255*alpha
    frame[fy0:fy1,fx0:fx1]=frame[fy0:fy1,fx0:fx1]*(1-a)+s[...,:3]*a
def ring(frame, x, y, p, cs=1):
    if not 0<=p<1: return
    e=1-(1-p)**3; r=17*cs*(0.35+0.9*e); op=0.85*(1-p)
    S=4; R=int(r+4); box=Image.new('L',((2*R)*S,(2*R)*S),0); d=ImageDraw.Draw(box)
    d.ellipse([(R-r)*S,(R-r)*S,(R+r)*S,(R+r)*S],outline=255,width=int(2*S))
    m=np.array(box.resize((2*R,2*R),Image.LANCZOS)).astype(np.float32)/255*op
    x0,y0=int(x)-R,int(y)-R
    fx0,fy0=max(0,x0),max(0,y0); fx1,fy1=min(W,x0+2*R),min(H,y0+2*R)
    if fx1<=fx0 or fy1<=fy0: return
    mm=m[fy0-y0:fy1-y0,fx0-x0:fx1-x0][...,None]
    frame[fy0:fy1,fx0:fx1]=frame[fy0:fy1,fx0:fx1]*(1-mm)+255*mm
cache={}
def load(path):
    if path not in cache:
        if len(cache)>12: cache.clear()
        im=Image.open(path).convert('RGB'); im.load(); cache[path]=im
    return cache[path]
SW,SH=2560,1600
def view(im, cam):
    cx,cy,z=cam; w,h=SW/z,SH/z
    x0=min(max(cx-w/2,0),SW-w); y0=min(max(cy-h/2,0),SH-h)
    return np.asarray(im.resize((W,H),Image.LANCZOS,box=(x0,y0,x0+w,y0+h)),dtype=np.float32),(x0,y0,w/W)
class Shot:
    def __init__(s,name):
        d=json.load(open(os.path.join(WD,name,'frames.json'))); s.f=d['frames']; s.t0=d['tStart']; s.dur=d['tEnd']-d['tStart']
        s.ts=[t-s.t0 for _,t in s.f]; s.log=[(l[0]-s.t0,l[1],l[2],l[3]) for l in d['log']]
        s.lt=[l[0] for l in s.log]; s.downs=[l[0] for l in s.log if l[3]==1]
    def cam(s,t):
        K=s.keys
        if t<=K[0][0]: return K[0][1:]
        for a,b in zip(K,K[1:]):
            if t<=b[0]:
                u=(t-a[0])/(b[0]-a[0]); u=u*u*u*(u*(6*u-15)+10)
                return tuple(a[j]+(b[j]-a[j])*u for j in (1,2,3))
        return K[-1][1:]
    def base(s,t):
        i=max(0,bisect.bisect_right(s.ts,t)-1); cam=s.cam(t)
        img,geo=view(load(s.f[i][0]),cam)
        # soften hard UI state jumps: dissolve from previous frame over 140ms
        if i>0:
            dt=t-s.ts[i]
            if dt<0.10 and s.ts[i]-s.ts[i-1]>0.05:
                prev,_=view(load(s.f[i-1][0]),cam)
                if np.abs(img[::8,::8]-prev[::8,::8]).mean()>1.5:
                    k=dt/0.10; k=k*k*(3-2*k); return prev*(1-k)+img*k, geo
        return img, geo
    def pos(s,t):
        i=bisect.bisect_right(s.lt,t)-1
        if i<0: return s.log[0][1:3]
        if i>=len(s.log)-1: return s.log[-1][1:3]
        a,b=s.log[i],s.log[i+1]; k=(t-a[0])/max(1e-6,b[0]-a[0])
        return a[1]+(b[1]-a[1])*k, a[2]+(b[2]-a[2])*k
    def render(s,t):
        fr,(gx,gy,gs)=s.base(t); z=s.cam(t)[2]; cs=1+(z-1)*0.6
        P=lambda x,y:((x-gx)/gs,(y-gy)/gs)
        ca=min(1,max(0,t/CF), max(0,(s.dur-t)/CF))
        ca=ca*ca*(3-2*ca)
        for d in s.downs:
            if d<=t<d+0.55: x,y=P(*s.pos(d)); ring(fr,x,y,(t-d)/0.55,cs)
        sc=1.0
        for d in s.downs:
            u=t-d
            if 0<=u<0.09: sc=1-0.14*(u/0.09)
            elif 0.09<=u<0.27: sc=0.86+0.14*((u-0.09)/0.18)
        # One sharp arrow per frame: a motion-blurred cursor reads as a doubled, jittering arrow.
        if ca>0: over(fr,*P(*s.pos(t)),sc*cs,ca)
        return fr
shots=[Shot(n) for n in 'ABCDEF']
A,B,C,D,E,F=shots
# Camera: it moves only while the cursor is travelling (or a page is changing) and holds
# perfectly still otherwise, so hold frames are identical and nothing shimmers. A slow
# continuous zoom made the cursor appear to vibrate in playback.
# Each move is (t_start, t_end, target camera, click index or None). When a click index
# is given, the target framing is shifted so that click lands well inside the frame.
MARGIN=170
def fit(cam, pt):
    cx,cy,z=cam; w,h=SW/z,SH/z
    x0=min(max(cx-w/2,0),SW-w); y0=min(max(cy-h/2,0),SH-h)
    if pt[0]<x0+MARGIN: x0=pt[0]-MARGIN
    if pt[0]>x0+w-MARGIN: x0=pt[0]+MARGIN-w
    if pt[1]<y0+MARGIN: y0=pt[1]-MARGIN
    if pt[1]>y0+h-MARGIN: y0=pt[1]+MARGIN-h
    x0=min(max(x0,0),SW-w); y0=min(max(y0,0),SH-h)
    return (x0+w/2, y0+h/2, z)
def cam_keys(s, start, moves):
    keys=[(0,)+start]; cur=start
    for t0,t1,to,ci in moves:
        if ci is not None: to=fit(to, s.pos(s.downs[ci]))
        keys.append((t0,)+cur); keys.append((t1,)+to); cur=to
    return keys
def check(s, name):
    for i,d in enumerate(s.downs):
        cx,cy,z=s.cam(d); w,h=SW/z,SH/z; x0=min(max(cx-w/2,0),SW-w); y0=min(max(cy-h/2,0),SH-h)
        x,y=s.pos(d); inside = x0+MARGIN*0.5<=x<=x0+w-MARGIN*0.5 and y0+MARGIN*0.5<=y<=y0+h-MARGIN*0.5
        print(f'{name} click {i} at ({x:.0f},{y:.0f}) zoom {z:.2f} view x {x0:.0f}-{x0+w:.0f} y {y0:.0f}-{y0+h:.0f}', 'OK' if inside else 'OUT OF FRAME')
        assert inside
c=A.downs[0]
A.keys=cam_keys(A,(1280,800,1),[(c-1.0,c-0.1,(1400,980,1.4),0)])
c=B.downs[0]
B.keys=cam_keys(B,(1280,800,1),[(c-0.8,c-0.1,(1280,790,1.13),0)])
c1,c2,c3=C.downs
C.keys=cam_keys(C,(1280,800,1),[(c1-0.8,c1-0.1,(1480,800,1.2),0),(c2-0.5,c2-0.1,(1480,800,1.2),1),(c3-0.5,c3-0.1,(1480,800,1.2),2)])
c1,c2,c3,c4,c5=D.downs
D.keys=cam_keys(D,(1480,800,1.2),[(c1-0.6,c1-0.1,(1480,850,1.22),0),(c2-0.6,c2-0.1,(1480,850,1.22),1),(c3-0.5,c3-0.1,(1480,850,1.22),2),(c4-0.5,c4-0.1,(1480,900,1.22),3),(c5-0.4,c5-0.1,(1480,900,1.22),4),(c5+0.15,c5+0.9,(1660,920,1.36),None)])
c1,c2,c3=E.downs
E.keys=cam_keys(E,(1660,920,1.36),[(c1-0.6,c1-0.1,(1480,930,1.2),0),(c2-0.7,c2-0.1,(1560,900,1.3),1),(c3-0.7,c3-0.1,(1620,950,1.4),2)])
f1,f2,f3,f4=F.downs
F.keys=cam_keys(F,(1330,775,1.2),[(f1-0.8,f1-0.1,(1330,775,1.2),0),(f1+0.2,f1+0.9,(1280,800,1),None),(f2-0.7,f2-0.1,(1400,760,1.18),1),(f3-0.8,f3-0.1,(1450,760,1.3),2),(f4-0.7,f4-0.1,(1300,720,1.22),3)])
for s,name in zip(shots,'ABCDEF'):
    assert all(a[0]<=b[0] for a,b in zip(s.keys,s.keys[1:])), (name, s.keys)
    check(s,name)
ff=subprocess.Popen(['ffmpeg','-y','-loglevel','error','-f','rawvideo','-pix_fmt','rgb24','-s',f'{W}x{H}','-r',str(FPS),'-i','-',
  '-c:v','libx264','-preset','slow','-crf',CRF,'-pix_fmt','yuv420p','-profile:v','high','-level','4.0','-tune','animation','-movflags','+faststart','-an',OUT],stdin=subprocess.PIPE)
sm=lambda k:k*k*(3-2*k)
n=0
for si,s in enumerate(shots):
    start = XF   # first XF seconds of each shot live inside the previous crossfade (F wraps into A)
    nxt = shots[(si+1)%len(shots)]
    t=start
    while t < s.dur - XF:
        ff.stdin.write(np.clip(s.render(t),0,255).astype(np.uint8).tobytes()); n+=1; t+=1/FPS
    for k in range(int(XF*FPS)):
        u=(k+0.5)/(XF*FPS); a=s.render(s.dur-XF+u*XF); b=nxt.render(u*XF)
        ff.stdin.write(np.clip(a*(1-sm(u))+b*sm(u),0,255).astype(np.uint8).tobytes()); n+=1
ff.stdin.close(); ff.wait(); print('frames',n, n/FPS,'s')
