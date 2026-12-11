"""Compile the production CarPlay artwork method with deterministic image downloads."""
import argparse
import pathlib
import subprocess
import tempfile

repo = pathlib.Path(__file__).resolve().parents[1]
parser = argparse.ArgumentParser()
parser.add_argument('--source', type=pathlib.Path, default=repo/'ios/Classes/TiAudiostreamCarPlaySceneDelegate.m')
args = parser.parse_args()
source = args.source.read_text()
start = source.index('- (void)applyArtworkForStation:')
method = source[start:source.index('\n}\n', start) + 2]
def function(signature):
    start = source.index(signature)
    return source[start:source.index('\n}', start) + 2]

sections = '\n'.join(function(signature) for signature in (
    'static NSString *TiAudiostreamStationString(',
    'static NSArray<NSString *> *TiAudiostreamCarPlayCategories(',
    'static NSArray<CPListSection *> *TiAudiostreamCarPlaySections(',
))

preamble = r'''
#import <Foundation/Foundation.h>
#import <CoreGraphics/CoreGraphics.h>
#import <objc/runtime.h>
@interface UIImage:NSObject
@property NSString *tag;
@property CGSize size;
@end
@implementation UIImage
@end
@interface CPListItem:NSObject
@property UIImage *image;
@end
@implementation CPListItem
@end
@interface CPListSection:NSObject
@property NSArray<CPListItem *> *items;
@property NSString *header;
-(instancetype)initWithItems:(NSArray *)items header:(NSString *)header sectionIndexTitle:(NSString *)indexTitle;
@end
@implementation CPListSection
-(instancetype)initWithItems:(NSArray *)items header:(NSString *)header sectionIndexTitle:(NSString *)indexTitle {
 if ((self = [super init])) { _items = [items copy]; _header = [header copy]; }
 return self;
}
@end
static NSMutableArray *downloads;
@interface TiAudiostreamContentLoader:NSObject
+(void)fetchURL:(NSURL*)url maxBytes:(NSUInteger)bytes completion:(void(^)(NSData*,NSURLResponse*,NSError*))completion;
@end
@implementation TiAudiostreamContentLoader
+(void)fetchURL:(NSURL*)url maxBytes:(NSUInteger)bytes completion:(void(^)(NSData*,NSURLResponse*,NSError*))completion{
 if(!downloads)downloads=[NSMutableArray new];[downloads addObject:[completion copy]];
}
@end
static UIImage *TiAudiostreamDecodeArtwork(NSData *data){
 if(!data.length)return nil;UIImage *image=[UIImage new];image.tag=[[NSString alloc]initWithData:data encoding:NSUTF8StringEncoding];image.size=CGSizeMake(10,10);return image;
}
#define TiAudiostreamCarPlaySceneDelegate Probe
@interface Probe:NSObject{NSCache<NSString*,UIImage*> *_artworkCache;NSMutableDictionary *_pendingArtwork;}
@end
@implementation Probe
'''
main = r'''
@end
CATEGORY_FUNCTIONS
static void complete(NSUInteger index, NSString *value){
 void(^completion)(NSData*,NSURLResponse*,NSError*)=downloads[index];
 completion([value dataUsingEncoding:NSUTF8StringEncoding],nil,nil);
 [[NSRunLoop currentRunLoop]runUntilDate:[NSDate dateWithTimeIntervalSinceNow:0.1]];
}
static void check(BOOL ok,NSString *name){printf("%s %s\n",ok?"PASS":"FAIL",name.UTF8String);if(!ok)exit(1);}
int main(){@autoreleasepool{
 Probe *probe=[Probe new];CPListItem *item=[CPListItem new];
 CPListItem *play=[CPListItem new], *first=[CPListItem new], *second=[CPListItem new], *third=[CPListItem new];
 NSArray *categories=TiAudiostreamCarPlayCategories(@[@{@"category":@"Live"},@{@"category":@"Live"},@{@"category":@"Episodes"}]);
 NSArray<CPListSection *> *grouped=TiAudiostreamCarPlaySections(@[first,second,third],categories,play);
 check(grouped.count==3 && grouped[0].header==nil && [grouped[0].items isEqualToArray:@[play]],@"grouped CarPlay list starts with the transport row");
 check([grouped[1].header isEqualToString:@"Live"] && [grouped[1].items isEqualToArray:@[first,second]] &&
       [grouped[2].header isEqualToString:@"Episodes"] && [grouped[2].items isEqualToArray:@[third]],@"category headers preserve contiguous row order");
 NSArray<CPListSection *> *flat=TiAudiostreamCarPlaySections(@[first,second],TiAudiostreamCarPlayCategories(@[@{},@{@"category":[NSNull null]}]),play);
 check(flat.count==1 && flat[0].header==nil && [flat[0].items isEqualToArray:@[play,first,second]],@"no category preserves legacy flat layout");

 [probe applyArtworkForStation:@{@"id":@"a",@"artwork":@"https://image.test/a.png"} toItem:item];
 [probe applyArtworkForStation:@{@"id":@"b",@"artwork":@"https://image.test/b.png"} toItem:item];
 complete(1,@"B");complete(0,@"A");
 check([item.image.tag isEqualToString:@"B"],@"reused row rejects previous station image");
 [probe applyArtworkForStation:@{@"id":@"b",@"artwork":@"https://image.test/c.png"} toItem:item];
 [probe applyArtworkForStation:@{@"id":@"b",@"artwork":@"https://image.test/d.png"} toItem:item];
 complete(3,@"D");complete(2,@"C");
 check([item.image.tag isEqualToString:@"D"],@"same station rejects previous image");
 [probe applyArtworkForStation:@{@"id":@"b",@"artwork":@"https://image.test/e.png"} toItem:item];
 [probe applyArtworkForStation:@{@"id":@"b"} toItem:item];complete(4,@"E");
 check(item.image==nil,@"cleared artwork cannot return from pending download");
 [probe applyArtworkForStation:@{@"id":@"b",@"artwork":@"https://image.test/f.png"} toItem:item];complete(5,nil);
 check(item.image==nil,@"failed newest image retains fallback");
 NSUInteger count=downloads.count;CPListItem *other=[CPListItem new];
 NSDictionary *same=@{@"artwork":@"https://image.test/shared.png"};
 [probe applyArtworkForStation:same toItem:item];[probe applyArtworkForStation:same toItem:item];[probe applyArtworkForStation:same toItem:other];
 check(downloads.count==count+1,@"same pending URL coalesces repeated refreshes and rows");complete(count,@"Shared");
 check([item.image.tag isEqualToString:@"Shared"]&&[other.image.tag isEqualToString:@"Shared"],@"shared download updates both current rows");
 [probe applyArtworkForStation:same toItem:[CPListItem new]];check(downloads.count==count+1,@"valid shared image cached");

}}
'''
with tempfile.TemporaryDirectory(prefix='tiaudiostream-carplay-') as tmp:
    path = pathlib.Path(tmp)
    (path/'probe.m').write_text(preamble + method + main.replace('CATEGORY_FUNCTIONS', sections))
    subprocess.run(['clang', '-fobjc-arc', '-framework', 'Foundation', '-framework', 'CoreGraphics', str(path/'probe.m'), '-o', str(path/'probe')], check=True)
    subprocess.run([str(path/'probe')], check=True)
