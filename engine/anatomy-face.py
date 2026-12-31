"""Surface landmarks only, normalized in the upright image."""
from pathlib import Path
import cv2 as cv, mediapipe as mp, numpy as np, sys,json
cv.setNumThreads(1)
model=Path(__file__).resolve().parents[1]/'.cache/acting/face_landmarker.task'
im=cv.imread(sys.argv[1])
if im is None: raise ValueError('image decode failed')
h,w=im.shape[:2]
if max(w,h)>1800:
 im=cv.resize(im,None,fx=1800/max(w,h),fy=1800/max(w,h),interpolation=cv.INTER_AREA)
opt=mp.tasks.vision.FaceLandmarkerOptions(base_options=mp.tasks.BaseOptions(model_asset_path=str(model)),num_faces=4,output_face_blendshapes=True)
out=[]
with mp.tasks.vision.FaceLandmarker.create_from_options(opt) as d:
 for mode in ['original','contrast']:
  img=im if mode=='original' else cv.cvtColor(cv.equalizeHist(cv.cvtColor(im,cv.COLOR_BGR2GRAY)),cv.COLOR_GRAY2BGR)
  result=d.detect(mp.Image(image_format=mp.ImageFormat.SRGB,data=cv.cvtColor(img,cv.COLOR_BGR2RGB)))
  for pts,shapes in zip(result.face_landmarks,result.face_blendshapes):
   if len(pts)!=478:continue
   out.append(dict(method=mode,points=[[round(k,6) for k in (p.x,p.y,p.z)] for p in pts],
                   coefficients={s.category_name:round(s.score,5) for s in shapes}))
  if out:break
print(json.dumps(dict(size=[w,h],faces=out),separators=(',',':'),allow_nan=False))
