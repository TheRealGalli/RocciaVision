"""Private, reusable lip sections and expression coefficients from a local constant-rate take."""
import json,sys
from pathlib import Path
import cv2 as cv
import mediapipe as mp
import numpy as np
cv.setNumThreads(1)
root=Path(__file__).resolve().parents[1]
model=root/'.cache/acting/face_landmarker.task'
def stamp(f):
    st=f.stat()
    return [st.st_size,st.st_mtime_ns//1000000]
def unit(d):
    return d/max(1e-8,np.linalg.norm(d))
def profile(xy):
    # Stable 3D axes from canthi and nasal bridge. Cancel nod/turn before measuring.
    a=(xy[33]+xy[133])*.5
    b=(xy[263]+xy[362])*.5
    dist=np.linalg.norm(b-a)
    if dist<24: return None
    ex=unit(b-a)
    ey=unit(np.cross(unit(np.cross(ex,xy[2]-xy[168])),ex))
    p=(xy-(a+b)*.5)@np.column_stack([ex,ey,unit(np.cross(ex,ey))])*231/dist
    top=p[[78,191,80,81,82,13,312,311,310,415,308]]
    bottom=p[[78,95,88,178,87,14,317,402,318,324,308]]
    if top[-1,0]-top[0,0]<60:return None
    def line(poly):
        a=poly[poly[:,0].argsort()]
        return np.interp(np.linspace(top[0,0],top[-1,0],11),a[:,0],a[:,1])
    hi,lo=line(top),line(bottom)
    mid=(hi[5]+lo[5])*.5
    row=[*list(hi-mid),*list(lo-mid),p[50,1],p[280,1],p[105,1],p[334,1],
         p[159,1]-p[145,1],p[386,1]-p[374,1],p[152,1]-p[2,1],p[17,1]-p[14,1],
         p[13,1]-p[0,1],p[13,2]-p[2,2],p[14,2]-p[2,2],p[13,0]-p[2,0]]
    return [round(float(z),3) for z in row] if np.all(np.isfinite(row)) else None
def run(video,detail,out):
    d=json.loads(detail.read_text())
    key=d['key']
    begin,count,fps=key[3:6]
    if d['format']!='vision-acting-detail-1' or key[0]!=stamp(video) or key[1]!=stamp(model):
        raise ValueError('capture or model changed')
    if not (0<=begin and 12<=fps<=30 and 0<count<=150*fps):raise ValueError('invalid range')
    signature=[key,stamp(Path(__file__)),mp.__version__,cv.__version__]
    if out.exists():
        if json.loads(out.read_text()).get('signature')!=signature:raise ValueError('Choose a new version')
        return
    cap=cv.VideoCapture(str(video))
    if not cap.isOpened() or abs(cap.get(cv.CAP_PROP_FPS)-fps)>.01:raise ValueError('constant-rate take required')
    start=max(0,begin-8)
    cap.set(cv.CAP_PROP_POS_FRAMES,start)
    opts=mp.tasks.vision.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),
            running_mode=mp.tasks.vision.RunningMode.VIDEO,num_faces=1,output_face_blendshapes=True)
    names=None
    rows=[]
    with mp.tasks.vision.FaceLandmarker.create_from_options(opts) as detector:
        for i in range(start,begin+count):
            ok,frame=cap.read()
            if not ok: raise ValueError('short take')
            im=mp.Image(image_format=mp.ImageFormat.SRGB,data=cv.cvtColor(frame,cv.COLOR_BGR2RGB))
            result=detector.detect_for_video(im,round(1000*i/fps))
            if i<begin:continue
            if not result.face_landmarks: rows.append(None); continue
            h,w=frame.shape[:2]
            points=np.array([[p.x*w,p.y*h,p.z*w] for p in result.face_landmarks[0]])
            labels={b.category_name:round(b.score,5) for b in result.face_blendshapes[0]}
            if len(points)!=478 or len(labels)!=52:raise ValueError('unexpected model')
            if names is None:names=sorted(labels)
            row=profile(points)
            rows.append(row+[labels[n] for n in names] if row else None)
    cap.release()
    if not names or not any(rows):raise ValueError('No face measured')
    cols=['upper'+str(i) for i in range(11)]+['lower'+str(i) for i in range(11)]+['cheekL','cheekR','browL','browR','lidL','lidR','jawHeight','lipLower','lipUpper','protrudeU','protrudeL','lipShift']+names
    data=dict(format='vision-contours-1',signature=signature,first=begin,fps=fps,channels=cols,rows=rows)
    with out.open('x') as f:json.dump(data,f,separators=(',',':'),allow_nan=False)
    print(sum(r is not None for r in rows),len(rows),len(cols))
if __name__=='__main__':run(*map(Path,sys.argv[1:4]))
