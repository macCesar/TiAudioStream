/**
 * ti.audiostream - CarPlay Audio Scene Delegate
 *
 * Copyright (c) 2026 César Estrada (macCesar)
 * Licensed under the MIT License
 */

#import "TiAudiostreamDiagnostics.h"
#import "TiAudiostreamCarPlaySceneDelegate.h"
#import "TiAudiostreamModule.h"
#import "TiAudiostreamContentLoader.h"
#import "TiAudiostreamArtwork.h"
#import <objc/runtime.h>
#import <AVFoundation/AVFoundation.h>
#import <MediaPlayer/MediaPlayer.h>

static NSString *const TiAudiostreamCarPlayDidConnectNotification = @"TiAudiostreamCarPlayDidConnectNotification";
static NSString *const TiAudiostreamCarPlayDidDisconnectNotification = @"TiAudiostreamCarPlayDidDisconnectNotification";
static NSString *const TiAudiostreamCarPlayDidPresentNowPlayingNotification = @"TiAudiostreamCarPlayDidPresentNowPlayingNotification";
static NSString *const TiAudiostreamAutomotiveStationSelectedNotification = @"TiAudiostreamAutomotiveStationSelectedNotification";
static NSString *const TiAudiostreamAutomotiveStationsDidChangeNotification = @"TiAudiostreamAutomotiveStationsDidChangeNotification";

@interface TiAudiostreamModule (AutomotiveInternal)
+ (NSArray<NSDictionary *> *)persistedAutomotiveStations;
+ (NSDictionary *)persistedCurrentAutomotiveStation;
+ (TiAudiostreamModule *)activeModule;
- (BOOL)carPlayNowPlayingReady;
- (NSString *)carPlayCurrentStreamURL;
- (void)refreshCarPlayNowPlayingItemForReason:(NSString *)reason;
- (void)carPlayTogglePlayPause;
@end

typedef void (^TiAudiostreamCarPlayCompletion)(void);
static NSString *TiAudiostreamStationString(id value) {
  return [value isKindOfClass:[NSString class]] ? value : nil;
}

static NSArray<NSString *> *TiAudiostreamCarPlayCategories(NSArray<NSDictionary *> *stations)
{
  NSMutableArray<NSString *> *categories = [NSMutableArray array];
  for (NSDictionary *station in stations) {
    if (![station isKindOfClass:[NSDictionary class]]) continue;
    [categories addObject:TiAudiostreamStationString(station[@"category"]) ?: @""];
  }
  return categories;
}

static NSArray<CPListSection *> *TiAudiostreamCarPlaySections(NSArray<CPListItem *> *items,
                                                             NSArray<NSString *> *categories,
                                                             CPListItem *playPauseItem)
{
  NSMutableArray<CPListSection *> *sections = [NSMutableArray array];
  NSMutableArray<CPListItem *> *rows = [NSMutableArray arrayWithObject:playPauseItem];
  NSString *header = @"";
  for (NSUInteger index = 0; index < items.count; index++) {
    NSString *category = categories[index];
    if (![category isEqualToString:header]) {
      [sections addObject:[[CPListSection alloc] initWithItems:rows
                                                        header:header.length ? header : nil
                                             sectionIndexTitle:nil]];
      rows = [NSMutableArray array];
      header = category;
    }
    [rows addObject:items[index]];
  }
  [sections addObject:[[CPListSection alloc] initWithItems:rows
                                                    header:header.length ? header : nil
                                         sectionIndexTitle:nil]];
  return sections;
}

@implementation TiAudiostreamCarPlaySceneDelegate {
  CPInterfaceController *_interfaceController;
  CPListTemplate *_rootTemplate;
  NSUInteger _pendingNowPlayingRequestID;
  NSMutableArray<CPListItem *> *_stationItems;
  NSArray<NSString *> *_stationItemIdentifiers;
  NSArray<NSString *> *_stationCategories;
  NSCache<NSString *, UIImage *> *_artworkCache;
  NSMutableDictionary<NSString *, NSHashTable<CPListItem *> *> *_pendingArtwork;
  CPListItem *_playPauseItem;
}

- (NSString *)playPauseTitle
{
  if ([self isPlaybackActive]) {
    return TiAudiostreamLocalized(@"ti_audiostream_pause", @"Pause");
  }
  return TiAudiostreamLocalized(@"ti_audiostream_play", @"Play");
}

// Associate every assignment with the row. A reused row invalidates the old URL
// even when it remains in the same station or the replacement has no artwork.
- (void)applyArtworkForStation:(NSDictionary *)station toItem:(CPListItem *)item API_AVAILABLE(ios(14.0))
{
  NSString *artworkURL = [station objectForKey:@"artwork"];
  if (![artworkURL isKindOfClass:[NSString class]]) artworkURL = nil;
  objc_setAssociatedObject(item, @selector(applyArtworkForStation:toItem:), artworkURL, OBJC_ASSOCIATION_COPY_NONATOMIC);
  [item setImage:nil];
  if (artworkURL.length == 0) return;
  if (!_artworkCache) {
    _artworkCache = [[NSCache alloc] init];
    _artworkCache.countLimit = 64;
    _artworkCache.totalCostLimit = 16 * 1024 * 1024;
  }
  UIImage *cached = [_artworkCache objectForKey:artworkURL];
  if (cached) { [item setImage:cached]; return; }
  if (!_pendingArtwork) _pendingArtwork = [NSMutableDictionary new];
  NSHashTable *waiters = _pendingArtwork[artworkURL];
  if (waiters) { [waiters addObject:item]; return; }
  waiters = [NSHashTable weakObjectsHashTable];
  [waiters addObject:item];
  _pendingArtwork[artworkURL] = waiters;
  __weak TiAudiostreamCarPlaySceneDelegate *weakSelf = self;
  [TiAudiostreamContentLoader fetchURL:[NSURL URLWithString:artworkURL] maxBytes:8 * 1024 * 1024 completion:^(NSData *data, NSURLResponse *response, NSError *error) {
    dispatch_async(dispatch_get_global_queue(DISPATCH_QUEUE_PRIORITY_DEFAULT, 0), ^{
      UIImage *image = TiAudiostreamDecodeArtwork(data);
      dispatch_async(dispatch_get_main_queue(), ^{
        TiAudiostreamCarPlaySceneDelegate *strongSelf = weakSelf;
        if (!strongSelf) return;
        NSHashTable *rows = strongSelf->_pendingArtwork[artworkURL];
        [strongSelf->_pendingArtwork removeObjectForKey:artworkURL];
        if (image) [strongSelf->_artworkCache setObject:image forKey:artworkURL cost:(NSUInteger)(image.size.width * image.size.height * 4)];
        for (CPListItem *row in rows) {
          if ([artworkURL isEqual:objc_getAssociatedObject(row, @selector(applyArtworkForStation:toItem:))]) [row setImage:image];
        }
      });
    });
  }];
}

- (NSString *)stationIdentifier:(NSDictionary *)station
{
  if (![station isKindOfClass:[NSDictionary class]]) {
    return @"";
  }

  NSString *streamURL = TiAudiostreamStationString([station objectForKey:@"streamUrl"]) ?: TiAudiostreamStationString([station objectForKey:@"url"]);
  if (streamURL.length > 0) {
    return [@"url:" stringByAppendingString:streamURL];
  }

  NSString *title = TiAudiostreamStationString([station objectForKey:@"stationName"]) ?: TiAudiostreamStationString([station objectForKey:@"title"]) ?: @"";
  NSString *subtitle = TiAudiostreamStationString([station objectForKey:@"subtitle"]) ?: TiAudiostreamStationString([station objectForKey:@"artist"]) ?: @"";
  return [NSString stringWithFormat:@"meta:%@|%@", title, subtitle];
}

- (NSArray<NSString *> *)stationIdentifiersFromStations:(NSArray<NSDictionary *> *)stations
{
  NSMutableArray<NSString *> *identifiers = [NSMutableArray array];
  for (NSDictionary *station in stations) {
    if (![station isKindOfClass:[NSDictionary class]]) {
      continue;
    }
    [identifiers addObject:[self stationIdentifier:station]];
  }
  return identifiers;
}

- (NSString *)displaySubtitleForStation:(NSDictionary *)station isCurrent:(BOOL)isCurrent
{
  NSString *subtitle = TiAudiostreamStationString([station objectForKey:@"subtitle"]) ?: TiAudiostreamStationString([station objectForKey:@"stationName"]) ?: TiAudiostreamStationString([station objectForKey:@"artist"]) ?: @"";
  if (isCurrent) {
    NSString *onAir = TiAudiostreamLocalized(@"ti_audiostream_on_air", @"On Air");
    if (subtitle.length > 0) {
      return [NSString stringWithFormat:@"%@ • %@", onAir, subtitle];
    }
    return onAir;
  }
  return subtitle;
}

// Decide which SINGLE row is the current station, evaluating all match signals in
// priority order across the whole list. Matching each row independently against two
// live sources (the persisted station AND the player's URL) marked two rows at once
// mid-switch — playAutomotiveStation persists the new station before setStream moves
// the player URL — and the stale double-mark stuck whenever the app's JS settled the
// state after the last scheduled refresh.
- (NSUInteger)indexOfCurrentStationInStations:(NSArray<NSDictionary *> *)stations
                               currentStation:(NSDictionary *)currentStation
{
  NSString *currentURL = nil;
  NSString *currentID = nil;
  NSString *currentTitle = nil;
  NSString *currentSubtitle = nil;
  if ([currentStation isKindOfClass:[NSDictionary class]]) {
    currentURL = TiAudiostreamStationString([currentStation objectForKey:@"streamUrl"]) ?: TiAudiostreamStationString([currentStation objectForKey:@"url"]);
    id rawID = [currentStation objectForKey:@"id"];
    currentID = ([rawID isKindOfClass:[NSString class]] || [rawID isKindOfClass:[NSNumber class]]) ? [NSString stringWithFormat:@"%@", rawID] : nil;
    currentTitle = TiAudiostreamStationString([currentStation objectForKey:@"stationName"]) ?: TiAudiostreamStationString([currentStation objectForKey:@"title"]);
    currentSubtitle = TiAudiostreamStationString([currentStation objectForKey:@"subtitle"]) ?: TiAudiostreamStationString([currentStation objectForKey:@"artist"]);
  }
  NSString *moduleURL = [[TiAudiostreamModule activeModule] carPlayCurrentStreamURL];

  NSUInteger byPersistedURL = NSNotFound;
  NSUInteger byID = NSNotFound;
  NSUInteger byLiveURL = NSNotFound;
  NSUInteger byTitle = NSNotFound;

  for (NSUInteger i = 0; i < stations.count; i++) {
    NSDictionary *station = stations[i];
    if (![station isKindOfClass:[NSDictionary class]]) {
      continue;
    }
    NSString *stationURL = TiAudiostreamStationString([station objectForKey:@"streamUrl"]) ?: TiAudiostreamStationString([station objectForKey:@"url"]);

    if (byPersistedURL == NSNotFound && stationURL.length > 0 && currentURL.length > 0 &&
        [stationURL isEqualToString:currentURL]) {
      byPersistedURL = i;
    }
    if (byID == NSNotFound && currentID.length > 0) {
      id rawID = [station objectForKey:@"id"];
      NSString *stationID = ([rawID isKindOfClass:[NSString class]] || [rawID isKindOfClass:[NSNumber class]]) ? [NSString stringWithFormat:@"%@", rawID] : nil;
      if (stationID.length > 0 && [stationID isEqualToString:currentID]) {
        byID = i;
      }
    }
    if (byLiveURL == NSNotFound && stationURL.length > 0 && moduleURL.length > 0 &&
        [stationURL isEqualToString:moduleURL]) {
      byLiveURL = i;
    }
    if (byTitle == NSNotFound && currentTitle.length > 0) {
      NSString *stationTitle = TiAudiostreamStationString([station objectForKey:@"stationName"]) ?: TiAudiostreamStationString([station objectForKey:@"title"]);
      NSString *stationSubtitle = TiAudiostreamStationString([station objectForKey:@"subtitle"]) ?: TiAudiostreamStationString([station objectForKey:@"artist"]);
      if (stationTitle.length > 0 && [stationTitle isEqualToString:currentTitle] &&
          ((stationSubtitle.length == 0 && currentSubtitle.length == 0) ||
           [stationSubtitle isEqualToString:currentSubtitle])) {
        byTitle = i;
      }
    }
  }

  // The user's last explicit selection wins over what is momentarily audible; the
  // live URL and the title comparison stay as fallbacks for stations persisted by
  // the host app with divergent fields.
  if (byPersistedURL != NSNotFound) {
    return byPersistedURL;
  }
  if (byID != NSNotFound) {
    return byID;
  }
  if (byLiveURL != NSNotFound) {
    return byLiveURL;
  }
  return byTitle;
}

- (BOOL)isPlaybackActive
{
  TiAudiostreamModule *module = [TiAudiostreamModule activeModule];
  return module != nil && [module.playing boolValue];
}

- (BOOL)isNowPlayingReady
{
  TiAudiostreamModule *module = [TiAudiostreamModule activeModule];
  return module != nil && [module carPlayNowPlayingReady];
}

- (NSString *)hostApplicationName
{
  NSBundle *bundle = [NSBundle mainBundle];
  NSString *displayName = [bundle objectForInfoDictionaryKey:@"CFBundleDisplayName"];
  if (displayName.length > 0) {
    return displayName;
  }

  NSString *bundleName = [bundle objectForInfoDictionaryKey:@"CFBundleName"];
  if (bundleName.length > 0) {
    return bundleName;
  }

  return @"Audio";
}

- (CPListTemplate *)buildRootTemplate API_AVAILABLE(ios(14.0))
{
  CPListTemplate *listTemplate = [[CPListTemplate alloc] initWithTitle:[self hostApplicationName]
                                                              sections:[self buildRootSections]];
  listTemplate.leadingNavigationBarButtons = @[];
  listTemplate.trailingNavigationBarButtons = @[];
  listTemplate.backButton = nil;
  listTemplate.emptyViewTitleVariants = @[ TiAudiostreamLocalized(@"ti_audiostream_empty_title", @"No playback options") ];
  listTemplate.emptyViewSubtitleVariants = @[ TiAudiostreamLocalized(@"ti_audiostream_empty_subtitle", @"Open the app on iPhone to refresh playback.") ];
  return listTemplate;
}

- (NSArray<CPListSection *> *)buildRootSections API_AVAILABLE(ios(14.0))
{
  __weak TiAudiostreamCarPlaySceneDelegate *weakSelf = self;
  NSMutableArray<CPListItem *> *items = [NSMutableArray array];
  NSDictionary *currentStation = [TiAudiostreamModule persistedCurrentAutomotiveStation];
  NSArray<NSDictionary *> *stations = [TiAudiostreamModule persistedAutomotiveStations];
  NSMutableArray<NSString *> *identifiers = [NSMutableArray array];
  NSUInteger currentIndex = [self indexOfCurrentStationInStations:stations currentStation:currentStation];

  for (NSUInteger stationIndex = 0; stationIndex < stations.count; stationIndex++) {
    NSDictionary *station = stations[stationIndex];
    if (![station isKindOfClass:[NSDictionary class]]) {
      continue;
    }

    BOOL isCurrent = (stationIndex == currentIndex);
    NSString *title = TiAudiostreamStationString([station objectForKey:@"title"]) ?: TiAudiostreamStationString([station objectForKey:@"programName"]) ?: TiAudiostreamStationString([station objectForKey:@"stationName"]) ?: @"Station";
    NSString *subtitle = [self displaySubtitleForStation:station isCurrent:isCurrent];
    CPListItem *stationItem = [[CPListItem alloc] initWithText:title detailText:subtitle];
    stationItem.playing = isCurrent && [self isPlaybackActive];
    stationItem.playingIndicatorLocation = CPListItemPlayingIndicatorLocationTrailing;
    stationItem.userInfo = station;
    [self applyArtworkForStation:station toItem:stationItem];
    stationItem.handler = ^(id<CPSelectableListItem> item, dispatch_block_t completionBlock) {
      NSDictionary *selectedStation = nil;
      if ([item isKindOfClass:[CPListItem class]]) {
        id userInfo = ((CPListItem *)item).userInfo;
        if ([userInfo isKindOfClass:[NSDictionary class]]) {
          selectedStation = (NSDictionary *)userInfo;
        }
      }
      TiAudiostreamCarPlaySceneDelegate *strongSelf = weakSelf;
      if (!strongSelf) {
        if (completionBlock) {
          completionBlock();
        }
        return;
      }

      [strongSelf handleStationSelection:selectedStation ?: station
                                  reason:@"station-selection"
                              completion:completionBlock];
    };
    [items addObject:stationItem];
    [identifiers addObject:[self stationIdentifier:station]];
  }

  _stationItems = [items mutableCopy];
  _stationCategories = TiAudiostreamCarPlayCategories(stations);
  _stationItemIdentifiers = [identifiers copy];

  // No stations registered? Return empty so the template's empty view shows.
  if (items.count == 0) {
    _playPauseItem = nil;
    return @[ [[CPListSection alloc] initWithItems:items] ];
  }

  // Leading Play/Pause row: CarPlay never pushes our Now Playing template, so this is the
  // only on-screen transport control. Kept out of _stationItems so the index mapping in
  // refreshStationItemsInPlace stays 1:1 with the persisted stations.
  _playPauseItem = [[CPListItem alloc] initWithText:[self playPauseTitle] detailText:nil];
  _playPauseItem.handler = ^(id<CPSelectableListItem> item, dispatch_block_t completionBlock) {
    [[TiAudiostreamModule activeModule] carPlayTogglePlayPause];
    if (completionBlock) {
      completionBlock();
    }
    TiAudiostreamCarPlaySceneDelegate *strongSelf = weakSelf;
    if (!strongSelf) {
      return;
    }
    // Snap the label to the new state; play/pause settles asynchronously so retry a couple times.
    for (NSNumber *delay in @[ @0.10, @0.40, @1.00 ]) {
      dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(delay.doubleValue * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
        [strongSelf refreshStationItemsInPlace];
      });
    }
  };

  return TiAudiostreamCarPlaySections(items, _stationCategories, _playPauseItem);
}

- (void)refreshStationItemsInPlace API_AVAILABLE(ios(14.0))
{
  NSArray<NSDictionary *> *stations = [TiAudiostreamModule persistedAutomotiveStations];
  NSDictionary *currentStation = [TiAudiostreamModule persistedCurrentAutomotiveStation];
  NSArray<NSString *> *identifiers = [self stationIdentifiersFromStations:stations];

  // Updating the template sections resets scroll. Reuse the existing rows while the
  // category boundaries and headings stay the same.
  NSArray<NSString *> *categories = TiAudiostreamCarPlayCategories(stations);
  if (_stationItems.count == 0 || _stationItems.count != stations.count ||
      ![_stationCategories isEqualToArray:categories]) {
    if (_rootTemplate) {
      [_rootTemplate updateSections:[self buildRootSections]];
    }
    return;
  }
  _stationItemIdentifiers = identifiers;

  [_playPauseItem setText:[self playPauseTitle]];

  NSUInteger currentIndex = [self indexOfCurrentStationInStations:stations currentStation:currentStation];

  [_stationItems enumerateObjectsUsingBlock:^(CPListItem *item, NSUInteger idx, BOOL *stop) {
    NSDictionary *station = idx < stations.count ? stations[idx] : nil;
    if (![station isKindOfClass:[NSDictionary class]]) {
      return;
    }

    BOOL isCurrent = (idx == currentIndex);
    NSString *title = TiAudiostreamStationString([station objectForKey:@"title"]) ?: TiAudiostreamStationString([station objectForKey:@"programName"]) ?: TiAudiostreamStationString([station objectForKey:@"stationName"]) ?: @"Station";
    NSString *subtitle = [self displaySubtitleForStation:station isCurrent:isCurrent];
    [item setText:title];
    [item setDetailText:subtitle];
    item.userInfo = station;
    item.playing = isCurrent && [self isPlaybackActive];
    item.playingIndicatorLocation = CPListItemPlayingIndicatorLocationTrailing;
    [self applyArtworkForStation:station toItem:item];
  }];
}

- (void)handleStationSelection:(NSDictionary *)station
                        reason:(NSString *)reason
                    completion:(TiAudiostreamCarPlayCompletion)completion API_AVAILABLE(ios(14.0))
{
  TiAudiostreamModule *module = [TiAudiostreamModule activeModule];
  if (!module) {
    TiAudiostreamDebugLog(@"[ti.audiostream] No active module available for station selection (%@)", reason);
    if (completion) {
      completion();
    }
    return;
  }

  [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamAutomotiveStationSelectedNotification
                                                      object:station];
  if (completion) {
    completion();
  }

  NSArray<NSNumber *> *refreshDelays = @[ @0.15, @0.60, @1.20 ];
  for (NSNumber *delay in refreshDelays) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(delay.doubleValue * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
      [self refreshStationItemsInPlace];
    });
  }
  TiAudiostreamDebugLog(@"[ti.audiostream] Staying on CarPlay station list after selection (%@)", reason ?: @"unknown");
}

- (void)presentNowPlayingTemplateAnimated:(BOOL)animated
                                    reason:(NSString *)reason
                                completion:(TiAudiostreamCarPlayCompletion)completion API_AVAILABLE(ios(14.0))
{
  if (!_interfaceController) {
    TiAudiostreamDebugLog(@"[ti.audiostream] Cannot push Now Playing (%@): no CarPlay interface controller", reason);
    if (completion) {
      completion();
    }
    return;
  }

  CPNowPlayingTemplate *template = [CPNowPlayingTemplate sharedTemplate];
  template.upNextButtonEnabled = NO;
  template.albumArtistButtonEnabled = NO;

  if (_interfaceController.topTemplate == template) {
    TiAudiostreamDebugLog(@"[ti.audiostream] Now Playing template already visible (%@)", reason);
    [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamCarPlayDidPresentNowPlayingNotification object:nil];
    if (completion) {
      completion();
    }
    return;
  }

  if ([_interfaceController.templates containsObject:template]) {
    TiAudiostreamDebugLog(@"[ti.audiostream] Returning to existing Now Playing template (%@)", reason);
    [_interfaceController popToTemplate:template
                               animated:animated
                             completion:^(BOOL success, NSError *error) {
                               if (success) {
                                 [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamCarPlayDidPresentNowPlayingNotification object:nil];
                                 if (completion) {
                                   completion();
                                 }
                                 return;
                               }

                               TiAudiostreamDebugLog(@"[ti.audiostream] Failed to return to Now Playing template (%@): %@",
                                 reason,
                                 error.localizedDescription ?: error);
                               if (completion) {
                                 completion();
                               }
                             }];
    return;
  }

  TiAudiostreamDebugLog(@"[ti.audiostream] Pushing Now Playing template (%@)", reason);
  [_interfaceController pushTemplate:template
                             animated:animated
                           completion:^(BOOL success, NSError *error) {
                             if (success) {
                               [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamCarPlayDidPresentNowPlayingNotification object:nil];
                               if (completion) {
                                 completion();
                               }
                               return;
                             }

                             TiAudiostreamDebugLog(@"[ti.audiostream] Failed to push Now Playing template (%@): %@",
                               reason,
                               error.localizedDescription ?: error);
                             if (completion) {
                               completion();
                             }
                           }];
}

- (void)presentNowPlayingWhenPlaybackIsReadyAnimated:(BOOL)animated
                                              reason:(NSString *)reason
                                             attempt:(NSUInteger)attempt
                                           requestID:(NSUInteger)requestID
                                          completion:(TiAudiostreamCarPlayCompletion)completion API_AVAILABLE(ios(14.0))
{
  if (requestID != _pendingNowPlayingRequestID) {
    if (completion) {
      completion();
    }
    return;
  }

  if ([self isNowPlayingReady]) {
    TiAudiostreamModule *module = [TiAudiostreamModule activeModule];
    [module refreshCarPlayNowPlayingItemForReason:[NSString stringWithFormat:@"%@-preflight", reason ?: @"unknown"]];
    TiAudiostreamDebugLog(@"[ti.audiostream] Presenting Now Playing immediately (%@)", reason);
    [self presentNowPlayingTemplateAnimated:animated reason:reason completion:completion];
    return;
  }

  if (attempt >= 24) {
    TiAudiostreamDebugLog(@"[ti.audiostream] Skipping delayed Now Playing push (%@): playback never became ready", reason);
    if (completion) {
      completion();
    }
    return;
  }

  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, (int64_t)(0.25 * NSEC_PER_SEC)), dispatch_get_main_queue(), ^{
    [self presentNowPlayingWhenPlaybackIsReadyAnimated:animated
                                               reason:reason
                                              attempt:attempt + 1
                                            requestID:requestID
                                           completion:completion];
  });
}

#pragma mark - UISceneDelegate

- (void)scene:(UIScene *)scene willConnectToSession:(UISceneSession *)session options:(UISceneConnectionOptions *)connectionOptions
{
  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay scene willConnect");
}

- (void)sceneDidDisconnect:(UIScene *)scene
{
  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay scene didDisconnect");
  [[NSNotificationCenter defaultCenter] removeObserver:self name:TiAudiostreamAutomotiveStationsDidChangeNotification object:nil];
}

#pragma mark - CPTemplateApplicationSceneDelegate

- (void)templateApplicationScene:(CPTemplateApplicationScene *)templateApplicationScene
    didConnectInterfaceController:(CPInterfaceController *)interfaceController
{
  _interfaceController = interfaceController;
  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay didConnectInterfaceController scenes=%lu", (unsigned long)[UIApplication sharedApplication].connectedScenes.count);

  // CarPlay asks MediaRemote for the active player almost immediately during
  // scene setup. Reassert before setRootTemplate so that first lookup resolves
  // to this app instead of caching an empty player path.
  [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamCarPlayDidConnectNotification object:nil];

  [[NSNotificationCenter defaultCenter] addObserver:self
                                           selector:@selector(handleAutomotiveStationsDidChange:)
                                               name:TiAudiostreamAutomotiveStationsDidChangeNotification
                                             object:nil];

  if (@available(iOS 14.0, *)) {
    __weak TiAudiostreamCarPlaySceneDelegate *weakSelf = self;
    _rootTemplate = [self buildRootTemplate];
    [_interfaceController setRootTemplate:_rootTemplate
                                 animated:NO
                               completion:^(BOOL success, NSError *error) {
                                 if (success) {
                                   TiAudiostreamCarPlaySceneDelegate *strongSelf = weakSelf;
                                   if (!strongSelf) {
                                     return;
                                   }
                                   TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay root template set");

                                 } else {
                                   TiAudiostreamDebugLog(@"[ti.audiostream] Failed to set CarPlay root template: %@", error.localizedDescription ?: error);
                                 }
                               }];
  }

  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay connected");
}

- (void)handleAutomotiveStationsDidChange:(NSNotification *)notification API_AVAILABLE(ios(14.0))
{
  if (![NSThread isMainThread]) {
    dispatch_async(dispatch_get_main_queue(), ^{
      [self handleAutomotiveStationsDidChange:notification];
    });
    return;
  }

  if (!_interfaceController) {
    return;
  }

  if (_rootTemplate) {
    [self refreshStationItemsInPlace];
    return;
  }

  _rootTemplate = [self buildRootTemplate];
  [_interfaceController setRootTemplate:_rootTemplate
                               animated:NO
                             completion:^(BOOL success, NSError *error) {
                               if (!success) {
                                 TiAudiostreamDebugLog(@"[ti.audiostream] Failed to refresh CarPlay root template: %@", error.localizedDescription ?: error);
                                 return;
                               }
                             }];
}

- (void)templateApplicationScene:(CPTemplateApplicationScene *)templateApplicationScene
    didConnectInterfaceController:(CPInterfaceController *)interfaceController
                        toWindow:(CPWindow *)window
{
  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay connected to window");
}

- (void)templateApplicationScene:(CPTemplateApplicationScene *)templateApplicationScene
    didDisconnectInterfaceController:(CPInterfaceController *)interfaceController
{
  _interfaceController = nil;
  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay disconnected");
  [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamCarPlayDidDisconnectNotification object:nil];
}

- (void)templateApplicationScene:(CPTemplateApplicationScene *)templateApplicationScene
    didDisconnectInterfaceController:(CPInterfaceController *)interfaceController
                         fromWindow:(CPWindow *)window
{
  TiAudiostreamDebugLog(@"[ti.audiostream] CarPlay disconnected from window");
  [[NSNotificationCenter defaultCenter] postNotificationName:TiAudiostreamCarPlayDidDisconnectNotification object:nil];
}

@end
