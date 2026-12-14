// Virtueller Bildschirm für Garry's Mod (docs/agents/gmod-vr.md, „Schärfe“).
//
// macOS begrenzt ein Fenster auf den Bildschirm, auf dem es entsteht. Damit Garry's Mod beide
// Augen in 3840 × 1920 rendern kann, egal welcher Monitor dranhängt (oder ob er gerade nur
// 1080p meldet), legt dieses Programm einen unsichtbaren Bildschirm an (CGVirtualDisplay, private
// API seit macOS 11, wie BetterDisplay/Sidecar) und macht ihn zum Hauptbildschirm. Das Spiel
// startet dort, ScreenCaptureKit nimmt das Fenster wie gewohnt auf.
//
//   virtueller-bildschirm <breite> <hoehe> <hz>
//
// Gibt „bereit <displayID>“ aus, sobald der Bildschirm Hauptbildschirm ist. Bleibt so lange,
// bis ein Prozess „gmod“ lief und wieder weg ist (oder SIGTERM) — dann verschwindet der
// Bildschirm und der Monitor ist wieder Hauptbildschirm.
#import <CoreGraphics/CoreGraphics.h>
#import <Foundation/Foundation.h>
#include <signal.h>

@interface CGVirtualDisplayDescriptor : NSObject
@property(retain, nonatomic) dispatch_queue_t queue;
@property(retain, nonatomic) NSString *name;
@property(nonatomic) unsigned int maxPixelsWide;
@property(nonatomic) unsigned int maxPixelsHigh;
@property(nonatomic) CGSize sizeInMillimeters;
@property(nonatomic) unsigned int productID;
@property(nonatomic) unsigned int vendorID;
@property(nonatomic) unsigned int serialNum;
@property(copy, nonatomic) void (^terminationHandler)(id, id);
@end

@interface CGVirtualDisplayMode : NSObject
- (instancetype)initWithWidth:(unsigned int)width
                       height:(unsigned int)height
                  refreshRate:(double)refreshRate;
@end

@interface CGVirtualDisplaySettings : NSObject
@property(nonatomic) unsigned int hiDPI;
@property(retain, nonatomic) NSArray *modes;
@end

@interface CGVirtualDisplay : NSObject
- (instancetype)initWithDescriptor:(CGVirtualDisplayDescriptor *)descriptor;
- (BOOL)applySettings:(CGVirtualDisplaySettings *)settings;
@property(readonly, nonatomic) CGDirectDisplayID displayID;
@end

static volatile sig_atomic_t stopNow = 0;
static void onSignal(int s) { (void)s; stopNow = 1; }

static BOOL gmodRunning(void) {
  return system("/usr/bin/pgrep -x gmod >/dev/null 2>&1") == 0;
}

int main(int argc, const char **argv) {
  @autoreleasepool {
    unsigned w = argc > 1 ? (unsigned)atoi(argv[1]) : 3840;
    unsigned h = argc > 2 ? (unsigned)atoi(argv[2]) : 2160;
    double hz = argc > 3 ? atof(argv[3]) : 60;
    setvbuf(stdout, NULL, _IOLBF, 0);
    signal(SIGTERM, onSignal);
    signal(SIGINT, onSignal);

    CGVirtualDisplayDescriptor *desc = [CGVirtualDisplayDescriptor new];
    desc.queue = dispatch_get_global_queue(QOS_CLASS_USER_INTERACTIVE, 0);
    desc.name = @"BGVR Spielbildschirm";
    desc.maxPixelsWide = w;
    desc.maxPixelsHigh = h;
    desc.sizeInMillimeters = CGSizeMake(w * 0.2, h * 0.2);
    desc.productID = 0xB6B6;
    desc.vendorID = 0xB6B6;
    desc.serialNum = 1;
    desc.terminationHandler = ^(id a, id b) { stopNow = 1; };
    CGVirtualDisplay *display = [[CGVirtualDisplay alloc] initWithDescriptor:desc];
    if (!display) { fprintf(stderr, "virtueller Bildschirm: anlegen fehlgeschlagen\n"); return 1; }

    CGVirtualDisplaySettings *settings = [CGVirtualDisplaySettings new];
    settings.hiDPI = 0;
    settings.modes = @[ [[CGVirtualDisplayMode alloc] initWithWidth:w height:h refreshRate:hz] ];
    if (![display applySettings:settings]) {
      fprintf(stderr, "virtueller Bildschirm: Modus %ux%u@%.0f abgelehnt\n", w, h, hz);
      return 1;
    }
    CGDirectDisplayID vid = display.displayID;

    // Warten, bis er auftaucht, dann zum Hauptbildschirm machen (Ursprung 0,0), den Monitor rechts daneben.
    for (int i = 0; i < 50 && CGDisplayPixelsWide(vid) == 0; i++) usleep(100000);
    CGDirectDisplayID ids[16];
    uint32_t n = 0;
    CGGetOnlineDisplayList(16, ids, &n);
    CGDisplayConfigRef cfg;
    CGBeginDisplayConfiguration(&cfg);
    CGConfigureDisplayOrigin(cfg, vid, 0, 0);
    int32_t x = (int32_t)w;
    for (uint32_t i = 0; i < n; i++) {
      if (ids[i] == vid) continue;
      CGConfigureDisplayOrigin(cfg, ids[i], x, 0);
      x += (int32_t)CGDisplayPixelsWide(ids[i]);
    }
    if (CGCompleteDisplayConfiguration(cfg, kCGConfigureForSession) != kCGErrorSuccess)
      fprintf(stderr, "virtueller Bildschirm: nicht zum Hauptbildschirm gemacht\n");
    usleep(500000);
    // macOS wählt anfangs einen skalierten Modus (halbe Größe) — den mit vollen Pixeln nehmen.
    CFArrayRef modes = CGDisplayCopyAllDisplayModes(vid, NULL);
    for (CFIndex i = 0; modes && i < CFArrayGetCount(modes); i++) {
      CGDisplayModeRef m = (CGDisplayModeRef)CFArrayGetValueAtIndex(modes, i);
      if (CGDisplayModeGetWidth(m) == w && CGDisplayModeGetPixelWidth(m) == w) {
        CGDisplayConfigRef c2;
        CGBeginDisplayConfiguration(&c2);
        CGConfigureDisplayWithDisplayMode(c2, vid, m, NULL);
        CGCompleteDisplayConfiguration(c2, kCGConfigureForSession);
        break;
      }
    }
    if (modes) CFRelease(modes);
    usleep(500000);
    printf("bereit %u (%zux%zu, Haupt: %s)\n", vid, CGDisplayPixelsWide(vid), CGDisplayPixelsHigh(vid),
           CGMainDisplayID() == vid ? "ja" : "nein");

    // Bis Garry's Mod lief und wieder weg ist (höchstens 5 Minuten aufs erste Erscheinen warten).
    BOOL seen = NO;
    for (int t = 0; !stopNow; t++) {
      BOOL run = gmodRunning();
      if (run) seen = YES;
      if (seen && !run) break;
      if (!seen && t > 150) break;
      sleep(2);
    }
    printf("virtueller Bildschirm: weg\n");
    display = nil;  // Freigeben entfernt ihn; macOS macht den Monitor wieder zum Hauptbildschirm.
  }
  return 0;
}
