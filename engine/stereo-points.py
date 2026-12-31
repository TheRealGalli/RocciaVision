"""Rectified stereo only. Float32 pixel disparities, zero = rejected match."""
import sys
import cv2 as cv
import numpy as np
cv.setNumThreads(1)
a,b=[cv.imread(f,cv.IMREAD_GRAYSCALE) for f in sys.argv[1:3]]
if a is None or b is None or a.shape!=b.shape or a.size>1000000:
    raise ValueError('Two rectified images of identical size, up to 1 MP each')
w=a.shape[1]
n=min(128,(w//4)//16*16)
if n<16:raise ValueError('Rectified images must be at least 64 px wide')
sgbm=cv.StereoSGBM_create(minDisparity=0,numDisparities=n,blockSize=5,P1=200,P2=800,
    uniquenessRatio=8,disp12MaxDiff=1,speckleWindowSize=20,speckleRange=2)
left=sgbm.compute(a,b).astype('float32')/16
right=sgbm.compute(cv.flip(b,1),cv.flip(a,1))[:,::-1].astype('float32')/16
y,x=np.indices(a.shape)
u=np.rint(x-left).astype(int)
r=right[y,u.clip(0,w-1)]
good=(left>=1)&(r>=1)&(u>=0)&(np.abs(r-left)<=1)
# Smooth black backgrounds can receive plausible disparities via aggregation.
def textured(image):
    f=image.astype('float32')
    return cv.blur(f*f,(5,5))-cv.blur(f,(5,5))**2>4.
good &= textured(a)&textured(b)[y,u.clip(0,w-1)]
left[~good]=0
sys.stdout.buffer.write(left.astype('<f4').tobytes())
