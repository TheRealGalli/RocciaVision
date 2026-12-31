#import <Foundation/Foundation.h>
#import <Vision/Vision.h>
#import <ImageIO/ImageIO.h>
static NSArray *joints(NSArray *items){
 NSMutableArray *out=[NSMutableArray array];
 for(VNRecognizedPointsObservation *o in items){
   NSMutableDictionary *j=[NSMutableDictionary dictionary];
   NSDictionary *points=[o recognizedPointsForGroupKey:VNRecognizedPointGroupKeyAll error:nil];
   for(NSString *name in points){
     VNRecognizedPoint *p=points[name];
     if(p.confidence>=.3 && p.x>=0 && p.x<=1 && p.y>=0 && p.y<=1)
       j[name]=@[@(p.x),@(1-p.y),@(p.confidence)];
   }
   if(j.count>=3)[out addObject:j];
 }
 return out;
}
int main(int argc,char **argv){@autoreleasepool{
 if(argc!=2)return 2;
 NSURL *url=[NSURL fileURLWithPath:@(argv[1])];
 CGImageSourceRef src=CGImageSourceCreateWithURL((__bridge CFURLRef)url,NULL);
 if(!src)return 3;
 CGImageRef im=CGImageSourceCreateThumbnailAtIndex(src,0,(__bridge CFDictionaryRef)@{(id)kCGImageSourceCreateThumbnailFromImageAlways:@YES,(id)kCGImageSourceCreateThumbnailWithTransform:@YES,(id)kCGImageSourceThumbnailMaxPixelSize:@1600});
 if(!im)return 4;
 VNImageRequestHandler *h=[[VNImageRequestHandler alloc]initWithCGImage:im options:@{}];
 VNDetectHumanBodyPoseRequest *body=[VNDetectHumanBodyPoseRequest new];
 VNDetectHumanHandPoseRequest *hand=[VNDetectHumanHandPoseRequest new];
 hand.maximumHandCount=4;
 if(![h performRequests:@[body,hand] error:nil])return 5;
 NSMutableDictionary *dict=[@{@"bodies":joints(body.results),@"hands":joints(hand.results)} mutableCopy];
 if(@available(macOS 14.0,*)){
   VNDetectAnimalBodyPoseRequest *animal=[VNDetectAnimalBodyPoseRequest new];
   if([h performRequests:@[animal] error:nil])dict[@"animals"]=joints(animal.results);
 }
 NSData *data=[NSJSONSerialization dataWithJSONObject:dict options:0 error:nil];
 fwrite(data.bytes,1,data.length,stdout);
 CGImageRelease(im);CFRelease(src);
 return 0;
}}
