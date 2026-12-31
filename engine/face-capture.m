// Feed one square RGBA frame at a time. No capture devices, files or network.
#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <CoreGraphics/CoreGraphics.h>

static NSArray *region(VNFaceLandmarkRegion2D *r, CGRect box) {
    NSMutableArray *out=[NSMutableArray array];
    for (NSUInteger j=0;j<r.pointCount;j++) {
        CGPoint p=r.normalizedPoints[j];
        [out addObject:@[@(box.origin.x+p.x*box.size.width),@(1-box.origin.y-p.y*box.size.height)]];
    }
    return out;
}

static NSDictionary *detect(CGImageRef im) {
    VNImageRequestHandler *handler=[[VNImageRequestHandler alloc] initWithCGImage:im options:@{}];
    VNDetectFaceLandmarksRequest *request=[VNDetectFaceLandmarksRequest new];
    NSError *error=nil;
    if (![handler performRequests:@[request] error:&error]) return @{@"error":error.localizedDescription ?: @"Vision unavailable"};
    if (request.results.count!=1) return @{@"count":@(request.results.count)};
    VNFaceObservation *face=request.results.firstObject;
    VNFaceLandmarks2D *l=face.landmarks;
    CGRect box=face.boundingBox;
    return @{@"count":@1,@"eye1":region(l.leftEye,box),@"eye2":region(l.rightEye,box),
             @"brow1":region(l.leftEyebrow,box),@"brow2":region(l.rightEyebrow,box),
             @"inner":region(l.innerLips,box),@"outer":region(l.outerLips,box),
             @"contour":region(l.faceContour,box),@"nose":region(l.noseCrest,box),
             @"noseEdge":region(l.nose,box),@"midline":region(l.medianLine,box),
             @"pupil1":region(l.leftPupil,box),@"pupil2":region(l.rightPupil,box)};
}

int main(void) {
    const size_t side=640, bytes=side*side*4;
    unsigned char *buf=malloc(bytes);
    CGColorSpaceRef rgb=CGColorSpaceCreateDeviceRGB();
    while (fread(buf,1,bytes,stdin)==bytes) @autoreleasepool {
        CGDataProviderRef data=CGDataProviderCreateWithData(NULL,buf,bytes,NULL);
        CGImageRef im=CGImageCreate(side,side,8,32,4*side,rgb,(CGBitmapInfo)kCGImageAlphaNoneSkipLast,data,NULL,false,kCGRenderingIntentDefault);
        if (!im) return 1;
        NSData *json=[NSJSONSerialization dataWithJSONObject:detect(im) options:0 error:NULL];
        fwrite(json.bytes,1,json.length,stdout);
        putchar('\n'); fflush(stdout);
        CGImageRelease(im); CGDataProviderRelease(data);
    }
    CGColorSpaceRelease(rgb); free(buf);
    return ferror(stdin)?1:0;
}
