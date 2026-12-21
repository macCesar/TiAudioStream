/**
 * ti.audiostream - Audio streaming module for Titanium
 *
 * Copyright (c) 2026 César Estrada (macCesar)
 * Licensed under the MIT License
 */

#import "TiModule.h"

@interface TiAudiostreamModule : TiModule

// Public API
- (void)setListeningAnalyticsEnabled:(id)args;
- (void)requestListeningStats:(id)unused;
- (NSArray *)getListeningHistory:(id)unused;
- (void)removeListeningSession:(id)args;
- (void)clearListeningHistory:(id)unused;
- (void)setStream:(id)args;
- (void)start:(id)unused;
- (void)play:(id)unused;
- (void)hardStop:(id)unused;
- (void)pause:(id)unused;
- (void)stop:(id)unused;
- (void)setMetadata:(id)args;
- (void)setMetadataRules:(id)args;
- (void)setCarCatalog:(id)args;
- (void)setAutomotiveStations:(id)args __attribute__((deprecated("Use setCarCatalog instead")));
- (void)setCurrentCarItem:(id)args;
- (void)setCurrentAutomotiveStation:(id)args __attribute__((deprecated("Use setCurrentCarItem instead")));

// Properties
@property (nonatomic, readwrite) NSNumber *volume;
@property (nonatomic, readonly) NSNumber *playing;

// Constants
@property (nonatomic, readonly) NSNumber *REMOTE_CONTROL_PLAY;
@property (nonatomic, readonly) NSNumber *REMOTE_CONTROL_PAUSE;
@property (nonatomic, readonly) NSNumber *REMOTE_CONTROL_STOP;
@property (nonatomic, readonly) NSNumber *REMOTE_CONTROL_PLAY_PAUSE;
@property (nonatomic, readonly) NSNumber *REMOTE_CONTROL_NEXT;
@property (nonatomic, readonly) NSNumber *REMOTE_CONTROL_PREV;

@end

/**
 * Resolve a module string through the host app's i18n. Titanium compiles
 * app/i18n/<lang>/strings.xml into the app bundle, so any key the app defines wins and the
 * device language picks the right one; apps that define nothing get the English fallback.
 * Keys use underscores to stay valid on Android too, where aapt2 silently drops resource
 * names containing dots.
 */
NS_INLINE NSString *TiAudiostreamLocalized(NSString *key, NSString *fallback)
{
  return NSLocalizedStringWithDefaultValue(key, nil, [NSBundle mainBundle], fallback, nil);
}
