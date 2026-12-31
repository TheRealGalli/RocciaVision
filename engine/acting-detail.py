"""Small, offline measurement pass for directed portraits. No decoded pixels stored."""
from pathlib import Path
import math, json, os, sys
import cv2 as cv
import mediapipe as mp
import numpy as np
cv.setNumThreads(1)
root=Path(__file__).resolve().parents[1]
model=root/'.cache/acting/face_landmarker.task'
def stamp(f):
    st=f.stat()
    return [st.st_size,st.st_mtime_ns//1000000]
def measure(video,script,cache):
    fps=script['fps']
    begin=round((script['from']-script['offset'])*fps)
    count=script['frames']
    if begin<0 or fps<1 or count<1: raise ValueError('check take range')
    key=[stamp(video),stamp(model),stamp(Path(__file__)),begin,count,fps,mp.__version__,cv.__version__]
    if cache.exists():
        prev=json.loads(cache.read_text())
        if prev.get('key')==key and len(prev.get('values',[]))==count:
            print('reused',count,'frames')
            return
    opts=mp.tasks.vision.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
            running_mode=mp.tasks.vision.RunningMode.VIDEO,num_faces=1,output_face_blendshapes=True)
    mouth=[78,191,80,81,82,13,312,311,310,415,308,324,318,402,317,14,87,178,88,95]
    ids=mouth+[61,291,0,17,50,280,33,263,133,362,105,334,152,1]
    blend=['jawOpen','mouthPucker','mouthFunnel','mouthClose','mouthSmileRight','mouthSmileLeft',
           'mouthLowerDownRight','mouthLowerDownLeft','mouthUpperUpRight','mouthUpperUpLeft',
           'eyeSquintRight','eyeSquintLeft','cheekSquintRight','cheekSquintLeft','browOuterUpRight','browOuterUpLeft']
    fields=['width','gap','left','right','outer','shoulder','bend','shrink','bias','cheekL','cheekR','lipTop','lipLow',
            'ivory','bottom','inkSpan','tilt','confidence']+blend
    rows=[]; goodFlows=[]; errors=[]; total=0; observed=0
    cap=cv.VideoCapture(str(video))
    if not cap.isOpened() or abs(cap.get(cv.CAP_PROP_FPS)-fps)>.01:raise ValueError('Use the constant-rate performance proxy')
    start=max(0,begin-8)
    cap.set(cv.CAP_PROP_POS_FRAMES,start)
    last=None
    with mp.tasks.vision.FaceLandmarker.create_from_options(opts) as detector:
        for i in range(start,begin+count):
            ok,frame=cap.read()
            if not ok: raise ValueError('Take is shorter than requested interval')
            image=mp.Image(image_format=mp.ImageFormat.SRGB,data=cv.cvtColor(frame,cv.COLOR_BGR2RGB))
            result=detector.detect_for_video(image,round(i*1000/fps))
            if not result.face_landmarks:
                last=None
                if i>=begin: rows.append(None)
                continue
            h,w=frame.shape[:2]
            gray=cv.cvtColor(frame,cv.COLOR_BGR2GRAY)
            lm=result.face_landmarks[0]
            bs={item.category_name:item.score for item in result.face_blendshapes[0]}
            if len(lm)!=478 or len(bs)!=52:raise ValueError('Unexpected face model')
            p=np.array([(lm[j].x*w,lm[j].y*h) for j in ids],np.float32)
            eyeL=(p[26]+p[28])*.5;eyeR=(p[27]+p[29])*.5
            v=eyeR-eyeL; distance=np.linalg.norm(v)
            if distance<20:raise ValueError('face too small')
            e=v/distance; ey=np.array([-e[1],e[0]])
            conf=np.zeros(len(ids))
            if last is not None:
                # Reject occluded points using forward-backward consistency.
                old,prior=last
                opt=dict(winSize=(15,15),maxLevel=2,criteria=(3,14,.01))
                f,found,err=cv.calcOpticalFlowPyrLK(old,gray,prior,None,**opt)
                b,back,_=cv.calcOpticalFlowPyrLK(gray,old,f,None,**opt)
                errFB=np.linalg.norm(b-prior,axis=1)
                ok=(found[:,0]>0)&(back[:,0]>0)&(errFB<1.6)&(err[:,0]<24)
                delta=np.linalg.norm(f-p,axis=1)
                conf=ok*np.exp(-np.square(delta/(distance*.049)))
                p+=((f-p)*(.39*conf[:,None])).astype(np.float32)
                if i>=begin:
                    goodFlows.append(int((conf>.25).sum()))
                    errors.extend(errFB[conf>.25].tolist())
                    total+=len(ids)
            last=(gray,p)
            if i<begin: continue
            observed+=1
            origin=(p[5]+p[15])*.5
            ratio=231/distance
            xy=(p-origin)@np.column_stack((e,ey))*ratio
            x,y=xy.T
            gap=max(0,float(y[15]-y[5]))
            width=float(x[10]-x[0])
            arch=(y[17]-y[3]+y[13]-y[7])*.5
            # Estimate enamel in the lip aperture from luminance & low red excess.
            # Only vertical distances and horizontal coverage leave this function.
            yy,xx=np.meshgrid(np.linspace(.025,.975,41),np.linspace(-.75,.75,35),indexing='ij')
            xx*=max(1,width)*.5
            upper=np.interp(xx,x[:11],y[:11]);low=np.interp(xx,x[[0,*range(19,9,-1)]],y[[0,*range(19,9,-1)]])
            coords=origin+(xx[:,:,None]*e+(upper+yy*(low-upper))[:,:,None]*ey)/ratio
            rgb=cv.remap(frame,coords.astype(np.float32),None,cv.INTER_LINEAR).astype(float)
            B,G,R=rgb.transpose(2,0,1)
            value=.66*G+.34*B-.72*np.maximum(R-G-12,0)
            ref=float(np.percentile(value,92))
            threshold=max(105.,min(164.,ref*.77))
            visible=np.clip((value-threshold+10)/24,0,1)
            central=np.median(visible[:,12:23],axis=1)
            mid=int(np.argmin(central[14:31]+.05*np.abs(np.arange(14,31)-22)))+14
            if np.min(central[14:31])>.55: mid=27
            enamel=np.sum(central[:mid])/41
            lower=np.sum(central[mid:])/41
            frac=np.mean(np.max(visible[:mid],axis=0))
            if gap<5:enamel=lower=frac=0
            center=(p[26]+p[27])*.5
            row=[width,gap,y[0],y[10],x[21]-x[20],arch,(y[3]+y[7])*.5-y[5],y[15]-(y[13]+y[17])*.5,
                 (y[13]-y[7])-(y[17]-y[3]),(p[24]-center)@ey*ratio,(p[25]-center)@ey*ratio,
                 y[5]-y[22],y[23]-y[15],enamel,lower,frac,float(e[1]),np.mean(conf)]+[bs[k] for k in blend]
            if not np.all(np.isfinite(row)):raise ValueError('bad landmarks')
            rows.append([round(float(v),4) for v in row])
    cap.release()
    if not observed:raise ValueError('No face measured')
    report=dict(observed=observed,frames=count,accepted=sum(goodFlows),attempted=total,
                medianReturnErrorPx=round(float(np.median(errors)),3) if errors else None)
    data={'format':'vision-acting-detail-1','key':key,'stats':report,'channels':fields,'values':rows}
    tmp=cache.with_suffix('.partial')
    tmp.write_text(json.dumps(data,separators=(',',':'),allow_nan=False))
    tmp.replace(cache)
    print(report)
if __name__=='__main__':
    video,script,cache=map(Path,sys.argv[1:4])
    measure(video,json.loads(script.read_text()),cache)
