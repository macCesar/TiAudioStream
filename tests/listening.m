// Compile with clang -fobjc-arc -framework Foundation tests/listening.m -o /tmp/listening
#import "../ios/Classes/TiAudiostreamListening.h"

@interface ListeningProbe : TiAudiostreamListening
@property int64_t clock;
@end

@implementation ListeningProbe
- (int64_t)nowMs { return self.clock; }
@end

// Substitute only the storage boundary to count writes during long playback.
@interface TestDefaults : NSUserDefaults
@property NSUInteger writes;
@property (copy) NSDictionary *saved;
@end

@implementation TestDefaults
- (NSDictionary *)dictionaryForKey:(NSString *)key { return self.saved; }
- (void)setObject:(id)value forKey:(NSString *)key {
  self.writes++;
  self.saved = value;
}
@end

int main(void) {
  @autoreleasepool {
    TestDefaults *store = [TestDefaults new];
    ListeningProbe *probe = [[ListeningProbe alloc] initWithDefaults:store];
    NSDictionary *source = @{@"contentId": @"episode", @"source": @"carplay"};
    assert(![probe playing:source] && !probe.snapshot && !store.writes);
    [probe enable:YES];
    NSDictionary *first = [probe playing:source];
    NSUInteger writes = store.writes;
    probe.clock = 3600125;
    assert(![probe playing:source]);
    assert([probe.snapshot[@"listenedSeconds"] doubleValue] == 3600.125);
    assert(store.writes == writes);
    [probe suspend:@"buffering"];
    probe.clock += 60000;
    [probe suspend:@"paused"];
    assert([probe.snapshot[@"listenedMs"] longLongValue] == 3600125);
    assert(![probe playing:source]);
    probe.clock += 875;
    NSDictionary *end = [probe finish:@"ended"];
    assert([end[@"sessionId"] isEqual:first[@"sessionId"]]);
    assert([end[@"listenedMs"] longLongValue] == 3601000);
    assert(![probe finish:@"stopped"] && probe.history.count == 1);
    [probe playing:source];
    probe.clock += 125;
    [probe suspend:@"paused"];
    [probe playing:source];
    probe.clock += 5000;
    probe = [[ListeningProbe alloc] initWithDefaults:store];
    assert([probe.history.lastObject[@"incomplete"] boolValue]);
    assert([probe.history.lastObject[@"listenedMs"] intValue] == 125);
    [probe remove:first[@"sessionId"]];
    assert(probe.history.count == 1);
    [probe clear];
    for (int i = 0; i < 501; i++) {
      [probe playing:@{@"contentId": @(i)}];
      [probe finish:@"replaced"];
    }
    assert(probe.history.count == 500 && [probe.history.firstObject[@"contentId"] intValue] == 1);
    [probe playing:source];
    [probe clear];
    assert(probe.snapshot && !probe.history.count);
    assert([[[probe enable:NO] objectForKey:@"endReason"] isEqual:@"disabled"]);
    assert(![probe playing:source]);
    puts("PASS disabled, monotonic duration, no periodic writes, recovery, retention, removal and clear");
  }
}
