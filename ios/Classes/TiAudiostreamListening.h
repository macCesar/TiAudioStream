#import <Foundation/Foundation.h>
#import <time.h>

// All records are property lists. Commit the checkpoint and history as one value
// so recovery cannot append a session that has already been finalized.
@interface TiAudiostreamListening : NSObject
- (instancetype)initWithDefaults:(NSUserDefaults *)defaults;
- (NSDictionary *)snapshot;
- (NSDictionary *)playing:(NSDictionary *)source;
- (void)suspend:(NSString *)state;
- (NSDictionary *)finish:(NSString *)reason;
- (NSDictionary *)enable:(BOOL)enabled;
- (NSArray *)history;
- (void)remove:(NSString *)sessionId;
- (void)clear;
@end

@implementation TiAudiostreamListening {
  NSUserDefaults *_defaults;
  NSMutableArray *_history;
  NSMutableDictionary *_active;
  BOOL _enabled;
  int64_t _started;
  int64_t _accumulated;
}

static NSString *const ListeningKey = @"ti.audiostream.listening";

- (instancetype)initWithDefaults:(NSUserDefaults *)defaults
{
  if ((self = [super init])) {
    _defaults = defaults;
    NSDictionary *saved = [defaults dictionaryForKey:ListeningKey];
    _enabled = [saved[@"enabled"] boolValue];
    _history = [saved[@"history"] mutableCopy] ?: [NSMutableArray array];
    _started = -1;
    _active = [saved[@"active"] mutableCopy];
    if (_active) {
      _accumulated = [_active[@"listenedMs"] longLongValue];
      [self finish:@"interrupted"];
    }
  }
  return self;
}

- (int64_t)nowMs
{
  return clock_gettime_nsec_np(CLOCK_MONOTONIC) / 1000000;
}

- (NSNumber *)timestamp
{
  return @((int64_t)(NSDate.date.timeIntervalSince1970 * 1000));
}

- (void)save
{
  NSMutableDictionary *saved = [@{@"enabled": @(_enabled), @"history": _history} mutableCopy];
  if (_active) saved[@"active"] = _active;
  [_defaults setObject:saved forKey:ListeningKey];
}

- (NSDictionary *)enable:(BOOL)enabled
{
  @synchronized (self) {
    if (_enabled == enabled) return nil;
    _enabled = enabled;
    if (!enabled && _active) return [self finish:@"disabled"];
    [self save];
    return nil;
  }
}

- (void)checkpoint:(NSString *)state
{
  _active[@"state"] = state;
  _active[@"listenedMs"] = @(_accumulated);
  _active[@"updatedAt"] = [self timestamp];
  [self save];
}

- (NSDictionary *)playing:(NSDictionary *)source
{
  @synchronized (self) {
    if (!_enabled || _started >= 0) return nil;
    BOOL first = !_active;
    _started = [self nowMs];
    if (first) {
      _active = [source mutableCopy];
      _active[@"sessionId"] = NSUUID.UUID.UUIDString;
      _active[@"startedAt"] = [self timestamp];
      _accumulated = 0;
    }
    [self checkpoint:@"playing"];
    return first ? [self snapshot] : nil;
  }
}

- (void)accumulate
{
  if (_started < 0) return;
  _accumulated += [self nowMs] - _started;
  _started = -1;
}

- (void)suspend:(NSString *)state
{
  @synchronized (self) {
    if (!_active || [_active[@"state"] isEqual:state]) return;
    [self accumulate];
    [self checkpoint:state];
  }
}

- (NSDictionary *)snapshot
{
  @synchronized (self) {
    if (!_active) return nil;
    NSMutableDictionary *record = [_active mutableCopy];
    int64_t elapsed = _accumulated + (_started < 0 ? 0 : [self nowMs] - _started);
    record[@"listenedMs"] = @(elapsed);
    record[@"listenedSeconds"] = @(elapsed / 1000.0);
    [record removeObjectForKey:@"updatedAt"];
    return [record copy];
  }
}

- (NSDictionary *)finish:(NSString *)reason
{
  @synchronized (self) {
    if (!_active) return nil;
    [self accumulate];
    NSMutableDictionary *record = [[self snapshot] mutableCopy];
    BOOL incomplete = [reason isEqual:@"interrupted"];
    record[@"state"] = @"ended";
    record[@"endReason"] = reason;
    record[@"incomplete"] = @(incomplete);
    record[@"endedAt"] = incomplete ? _active[@"updatedAt"] : [self timestamp];
    _active = nil;
    [_history addObject:[record copy]];
    if (_history.count > 500) [_history removeObjectAtIndex:0];
    [self save];
    return [record copy];
  }
}

- (NSArray *)history
{
  @synchronized (self) {
    return [_history copy];
  }
}

- (void)remove:(NSString *)sessionId
{
  @synchronized (self) {
    NSUInteger index = [_history indexOfObjectPassingTest:^BOOL(NSDictionary *record, NSUInteger idx, BOOL *stop) {
      return [record[@"sessionId"] isEqual:sessionId];
    }];
    if (index == NSNotFound) return;
    [_history removeObjectAtIndex:index];
    [self save];
  }
}

- (void)clear
{
  @synchronized (self) {
    [_history removeAllObjects];
    [self save];
  }
}
@end
