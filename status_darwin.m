#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>
extern void pbCommand(char *, char *);
static void PBDispatch(NSString *kind, NSString *value) {
    pbCommand((char *)kind.UTF8String, (char *)(value ?: @"").UTF8String);
}

@interface PBWindow : NSPanel
@end
@implementation PBWindow
- (BOOL)canBecomeKeyWindow { return YES; }
- (BOOL)canBecomeMainWindow { return NO; }
@end

@interface PBStack : NSView
@end
@implementation PBStack
- (BOOL)isFlipped { return YES; }
@end

// Text and icons sit below transparent hit targets so the whole row is clickable.
@interface PBHit : NSButton
@property(nonatomic,strong) NSTrackingArea *area;
@property(nonatomic,copy) NSString *route;
@property(nonatomic,copy) NSString *value;
@end
@implementation PBHit
- (void)updateTrackingAreas {
    [super updateTrackingAreas];
    if (self.area) [self removeTrackingArea:self.area];
    self.area=[[NSTrackingArea alloc] initWithRect:NSZeroRect
        options:NSTrackingActiveAlways|NSTrackingInVisibleRect|NSTrackingMouseEnteredAndExited
        owner:self userInfo:nil];
    [self addTrackingArea:self.area];
}
- (void)mouseEntered:(NSEvent *)event { self.layer.backgroundColor=[NSColor.labelColor colorWithAlphaComponent:0.07].CGColor; }
- (void)mouseExited:(NSEvent *)event { self.layer.backgroundColor=nil; }
@end

@interface PBController : NSObject <NSWindowDelegate,NSTextFieldDelegate>
@property(nonatomic,strong) NSStatusItem *item;
@property(nonatomic,strong) PBWindow *panel;
@property(nonatomic,strong) NSDictionary *state;
@property(nonatomic,strong) PBStack *stack;
@property(nonatomic,strong) NSTextField *capture;
@property(nonatomic,strong) NSTextField *hint;
@property(nonatomic,strong) id localMonitor, outsideMonitor;
@property(nonatomic) BOOL saving;
@property(nonatomic) NSUInteger notice;
@end

static const CGFloat width=354;
static const CGFloat height=366;
static PBController *controller;
static NSDictionary *pending;
static NSColor *tone(NSString *status) {
    if ([status isEqual:@"已阻塞"]) return NSColor.systemRedColor;
    if ([status isEqual:@"等我确认"]) return NSColor.systemOrangeColor;
    if ([status isEqual:@"已完成"]) return NSColor.systemGreenColor;
    return [status isEqual:@"进行中"]? NSColor.systemBlueColor : NSColor.secondaryLabelColor;
}
static NSImage *symbol(NSString *name, CGFloat size) {
    NSImage *im=[NSImage imageWithSystemSymbolName:name accessibilityDescription:nil];
    return [im imageWithSymbolConfiguration:[NSImageSymbolConfiguration configurationWithPointSize:size weight:NSFontWeightMedium]];
}

@implementation PBController
- (instancetype)init {
    if ((self=[super init])) {
        _item=[NSStatusBar.systemStatusBar statusItemWithLength:NSSquareStatusItemLength];
        NSStatusBarButton *b=_item.button;
        NSImage *mark=[NSBundle.mainBundle imageForResource:@"tray"];
        if (mark) {
            mark.size=NSMakeSize(18,18);
            mark.template=YES;
        }
        b.image=mark ?: symbol(@"water.waves",16);
        b.font=[NSFont monospacedDigitSystemFontOfSize:12 weight:NSFontWeightSemibold];
        b.toolTip=@"PlanBuoy · 续行";
        [b setAccessibilityLabel:@"PlanBuoy 续行"];
        b.target=self;
        b.action=@selector(toggle:);
        [b sendActionOn:NSEventMaskLeftMouseDown|NSEventMaskRightMouseDown];
    }
    return self;
}
// A persisted snapshot may arrive before AppKit creates the item. Apply both
// the initial and subsequent snapshots without opening or activating anything.
- (void)setState:(NSDictionary *)snapshot {
    if ([_state isEqual:snapshot]) return;
    NSInteger previous=[_state[@"reviewCount"] integerValue];
    _state=snapshot;
    NSInteger count=[snapshot[@"reviewCount"] integerValue];
    if (count!=previous) {
        NSStatusBarButton *b=_item.button;
        b.title=count>99?@"99+":count?@(count).stringValue:@"";
        b.imagePosition=count?NSImageLeft:NSImageOnly;
        _item.length=count?NSVariableStatusItemLength:NSSquareStatusItemLength;
        NSString *label=count?[NSString stringWithFormat:@"PlanBuoy · %ld 项等我确认",(long)count]:@"PlanBuoy · 续行";
        b.toolTip=label;
        b.accessibilityLabel=label;
    }
    if (_panel.isVisible) {
        [self render];
        if (count!=previous) [self position];
    }
}
- (void)prepare {
    if (_panel) return;
    NSRect frame=NSMakeRect(0,0,width,height);
    _panel=[[PBWindow alloc] initWithContentRect:frame styleMask:NSWindowStyleMaskBorderless|NSWindowStyleMaskNonactivatingPanel backing:NSBackingStoreBuffered defer:NO];
    _panel.delegate=self;
    _panel.title=@"PlanBuoy 速览";
    _panel.level=NSPopUpMenuWindowLevel;
    _panel.floatingPanel=YES;
    _panel.releasedWhenClosed=NO;
    _panel.opaque=NO;
    _panel.backgroundColor=NSColor.clearColor;
    _panel.hasShadow=YES;
    _panel.hidesOnDeactivate=NO;
    _panel.animationBehavior=NSWindowAnimationBehaviorNone;
    _panel.collectionBehavior=NSWindowCollectionBehaviorCanJoinAllSpaces|NSWindowCollectionBehaviorFullScreenAuxiliary|NSWindowCollectionBehaviorTransient|NSWindowCollectionBehaviorIgnoresCycle;
    _stack=[[PBStack alloc] initWithFrame:frame];
    _stack.autoresizingMask=NSViewWidthSizable|NSViewHeightSizable;
    _stack.wantsLayer=YES;
    _stack.layer.cornerRadius=16;
    _stack.layer.masksToBounds=YES;
    _panel.contentView=_stack;
    _capture=[[NSTextField alloc] initWithFrame:NSMakeRect(47,284,246,24)];
    _capture.font=[NSFont systemFontOfSize:13];
    _capture.placeholderString=@"记下插单或灵感…";
    _capture.accessibilityLabel=@"快速记录到收集箱";
    _capture.bordered=NO;
    _capture.drawsBackground=NO;
    _capture.focusRingType=NSFocusRingTypeNone;
    _capture.usesSingleLineMode=YES;
    _capture.cell.scrollable=YES;
    _capture.target=self;
    _capture.action=@selector(submit:);
    _capture.delegate=self;
    [_stack addSubview:_capture];
    _panel.initialFirstResponder=_capture;
}
- (void)surface:(NSRect)rect fill:(NSColor *)fill radius:(CGFloat)radius {
    NSView *v=[[NSView alloc] initWithFrame:rect];
    v.wantsLayer=YES;
    v.layer.backgroundColor=fill.CGColor;
    v.layer.cornerRadius=radius;
    v.layer.cornerCurve=kCACornerCurveContinuous;
    [_stack addSubview:v];
}
- (NSTextField *)text:(NSString *)value rect:(NSRect)rect size:(CGFloat)size heavy:(BOOL)heavy color:(NSColor *)color {
    NSTextField *field=[NSTextField labelWithString:value?:@""];
    field.font=[NSFont systemFontOfSize:size weight:heavy?NSFontWeightSemibold:NSFontWeightRegular];
    field.textColor=color;
    field.frame=rect;
    field.lineBreakMode=NSLineBreakByTruncatingTail;
    field.maximumNumberOfLines=1;
    field.toolTip=value;
    [_stack addSubview:field];
    return field;
}
- (void)icon:(NSString *)name x:(CGFloat)x y:(CGFloat)y size:(CGFloat)size color:(NSColor *)color {
    NSImageView *image=[[NSImageView alloc] initWithFrame:NSMakeRect(x,y,22,22)];
    image.image=symbol(name,size);
    image.contentTintColor=color;
    [_stack addSubview:image];
}
- (void)hit:(NSString *)title rect:(NSRect)rect route:(NSString *)route value:(NSString *)value {
    PBHit *button=[[PBHit alloc] initWithFrame:rect];
    button.bordered=NO;
    button.title=@"";
    button.route=route;
    button.value=value;
    button.toolTip=title;
    button.accessibilityLabel=title;
    button.target=self;
    button.action=@selector(activate:);
    button.wantsLayer=YES;
    button.layer.cornerRadius=10;
    [_stack addSubview:button];
}
- (void)render {
    NSString *theme=_state[@"theme"];
    _panel.appearance=[theme isEqual:@"dark"]?[NSAppearance appearanceNamed:NSAppearanceNameDarkAqua]:
      [theme isEqual:@"light"]?[NSAppearance appearanceNamed:NSAppearanceNameAqua]:nil;
    [_panel.effectiveAppearance performAsCurrentDrawingAppearance:^{
        [self paint];
    }];
}
- (void)paint {
    for (NSView *v in _stack.subviews.copy) if (v!=_capture) [v removeFromSuperview];

    NSColor *fg=NSColor.labelColor,*muted=NSColor.secondaryLabelColor;
    BOOL night=[[_panel.effectiveAppearance bestMatchFromAppearancesWithNames:@[NSAppearanceNameAqua,NSAppearanceNameDarkAqua]] isEqual:NSAppearanceNameDarkAqua];
    _stack.layer.backgroundColor=[NSColor colorWithWhite:night?.13:1 alpha:1].CGColor;
    if(night) muted=[NSColor colorWithWhite:.76 alpha:1];
    NSColor *accent=fg;
    NSDictionary *main=[_state[@"main"] isKindOfClass:NSDictionary.class]?_state[@"main"]:nil;
    BOOL waiting=[main[@"status"] isEqual:@"等我确认"];
    NSColor *amber=night?[NSColor colorWithSRGBRed:1 green:.76 blue:.45 alpha:1]:
                         [NSColor colorWithSRGBRed:.54 green:.26 blue:.02 alpha:1];
    
    [self text:@"PlanBuoy" rect:NSMakeRect(20,13,112,21) size:15 heavy:YES color:fg];
    [self text:@"开发路线" rect:NSMakeRect(242,15,62,19) size:12 heavy:YES color:accent];
    [self hit:@"开发路线" rect:NSMakeRect(234,7,67,32) route:@"route" value:main[@"route"]?:@""];
    [self icon:@"gearshape" x:310 y:12 size:14 color:muted];
    [self hit:@"偏好设置" rect:NSMakeRect(305,7,32,32) route:@"settings" value:@""];
    [self surface:NSMakeRect(12,45,330,101) fill:[fg colorWithAlphaComponent:night?.08:.055] radius:16];
    [self icon:@"pin.fill" x:20 y:53 size:10 color:accent];
    NSString *label=main?[NSString stringWithFormat:@"当前主线  ·  %@%@",main[@"project"],[main[@"demo"] boolValue]?@"  ·  示例":@""]:@"当前主线";
    if (main[@"step"]) {
        [self text:label rect:NSMakeRect(44,56,135,17) size:11 heavy:YES color:accent];
        NSTextField *step=[self text:main[@"step"] rect:NSMakeRect(180,56,55,17) size:11 heavy:YES color:accent];
        step.alignment=NSTextAlignmentRight;
    } else {
        [self text:label rect:NSMakeRect(44,56,198,17) size:11 heavy:YES color:accent];
    }
    if (waiting) {
        [self surface:NSMakeRect(246,52,83,23) fill:[NSColor.systemOrangeColor colorWithAlphaComponent:night?.16:.15] radius:11.5];
        [self icon:@"clock.fill" x:249 y:52 size:10 color:amber];
        [self text:@"等我确认" rect:NSMakeRect(271,56,54,17) size:11 heavy:YES color:amber];
    } else if (main) {
        NSTextField *status=[self text:main[@"status"] rect:NSMakeRect(244,56,83,17) size:11 heavy:YES color:accent];
        status.alignment=NSTextAlignmentRight;
    }
    [self text:main[@"title"]?:@"还没有主线" rect:NSMakeRect(26,77,267,23) size:15 heavy:YES color:fg];
    NSTextField *next=[self text:main[@"next"]?:@"接入后，对话进展会显示在这里。" rect:NSMakeRect(26,101,301,38) size:13 heavy:NO color:[fg colorWithAlphaComponent:.79]];
    // Balance a short two-clause instruction at a natural pause when possible.
    NSString *line=next.stringValue;
    NSDictionary *attrs=@{NSFontAttributeName:next.font};
    CGFloat limit=next.bounds.size.width-5;
    if (line.length<100 && [line sizeWithAttributes:attrs].width>limit) {
        NSRange split=[line rangeOfCharacterFromSet:[NSCharacterSet characterSetWithCharactersInString:@"，。；"]];
        if (split.location!=NSNotFound) {
            NSString *first=[line substringToIndex:NSMaxRange(split)];
            NSString *second=[line substringFromIndex:NSMaxRange(split)];
            if ([first sizeWithAttributes:attrs].width<limit && [second sizeWithAttributes:attrs].width<limit)
                next.stringValue=[NSString stringWithFormat:@"%@\n%@",first,second];
        }
    }
    next.usesSingleLineMode=NO;
    next.cell.wraps=YES;
    next.maximumNumberOfLines=2;
    next.lineBreakMode=NSLineBreakByWordWrapping;
    next.cell.truncatesLastVisibleLine=YES;
    BOOL openPlan=main[@"route"] && !waiting;
    [self hit:waiting?[@"查看待确认任务 · " stringByAppendingString:main[@"title"]]:main[@"summary"]?:@"打开工作台"
         rect:NSMakeRect(13,46,328,98) route:openPlan?@"route":main?@"task":@"open"
        value:openPlan?main[@"route"]:main[@"id"]];
    if(main){
        [self icon:@"doc.on.doc" x:302 y:77 size:14 color:accent];
        [self hit:@"复制主线交接摘要" rect:NSMakeRect(294,71,37,31) route:@"copy" value:main[@"summary"]];
    }
    NSArray *titles=@[@"等我确认",@"进行中",@"已阻塞"];
    NSArray *glyphs=@[@"clock.fill",@"circle.lefthalf.filled",@"pause.circle.fill"];
    for(int i=0;i<3;i++){
        CGFloat x=15+i*110;
        NSString *status=titles[i];
        [self icon:glyphs[i] x:x+1 y:157 size:12 color:tone(status)];
        [self text:status rect:NSMakeRect(x+25,159,55,19) size:12 heavy:NO color:fg];
        [self text:[_state[@"counts"][i] stringValue]?:@"0" rect:NSMakeRect(x+81,158,25,20) size:13 heavy:YES color:fg];
        NSString *single=i==0?_state[@"singleReview"]:nil;
        NSString *hint=single?@"查看待确认任务":[NSString stringWithFormat:@"%@ · %@ 项",status,_state[@"counts"][i]?:@0];
        [self hit:hint rect:NSMakeRect(x,152,104,32) route:i==0?@"review":@"status" value:single?:status];
    }
    [self surface:NSMakeRect(21,190,312,1) fill:[fg colorWithAlphaComponent:.09] radius:0];
    NSArray *rows=_state[@"rows"];
    for(NSUInteger i=0;i<MIN(rows.count,2);i++){
        CGFloat y=197+i*35;
        NSDictionary *row=rows[i];
        NSUInteger k=[titles indexOfObject:row[@"status"]];
        [self icon:k==NSNotFound?@"circle":glyphs[k] x:18 y:y+5 size:12 color:tone(row[@"status"])];
        [self text:row[@"title"] rect:NSMakeRect(46,y+6,190,21) size:13 heavy:NO color:fg];
        NSTextField *who=[self text:row[@"agent"] rect:NSMakeRect(240,y+7,65,19) size:11 heavy:NO color:muted];
        who.alignment=NSTextAlignmentRight;
        [self icon:@"chevron.right" x:309 y:y+5 size:10 color:muted];
        [self hit:row[@"title"] rect:NSMakeRect(13,y,328,33) route:@"task" value:row[@"id"]];
    }
    if(!rows.count)[self text:@"没有其他待处理事项" rect:NSMakeRect(25,217,291,24) size:13 heavy:NO color:muted];
    [self surface:NSMakeRect(13,272,328,41) fill:[fg colorWithAlphaComponent:.066] radius:13];
    [self icon:@"plus.circle" x:20 y:282 size:15 color:muted];
    [self icon:@"return" x:305 y:282 size:13 color:muted];
    [self hit:@"记入收集箱" rect:NSMakeRect(298,274,38,37) route:@"add" value:@""];
    _hint=[self text:_saving?@"正在保存…":@"回车存入收集箱" rect:NSMakeRect(23,330,187,20) size:11 heavy:NO color:muted];
    [self text:@"打开工作台" rect:NSMakeRect(243,328,70,21) size:12 heavy:YES color:accent];
    [self icon:@"arrow.up.right" x:309 y:325 size:11 color:accent];
    [self hit:@"打开工作台" rect:NSMakeRect(233,320,105,33) route:@"open" value:@""];
    [_stack sortSubviewsUsingFunction:compareViews context:(__bridge void*)_capture];
}
static NSComparisonResult compareViews(NSView *a,NSView *b,void *context){
    NSView *field=(__bridge NSView*)context;
    return a==field?NSOrderedDescending:(b==field?NSOrderedAscending:NSOrderedSame);
}
- (void)feedback:(NSString *)message {
    _hint.stringValue=message;
    NSUInteger index=++_notice;
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW,2*NSEC_PER_SEC),dispatch_get_main_queue(),^{
        if(index==self.notice&&!self.saving)self.hint.stringValue=@"回车存入收集箱";
    });
}
- (void)submit:(id)sender {
    if (_saving) return;
    if (!_state) { [self feedback:@"工作区尚未就绪，请稍后再试"]; return; }
    NSString *value=[_capture.stringValue stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
    if (!value.length) {[_panel makeFirstResponder:_capture];return;}
    if (value.length>140){[self feedback:@"请控制在 140 个字符内"];return;}
    _saving=YES;
    _capture.editable=NO;
    _hint.stringValue=@"正在保存…";
    PBDispatch(@"add",value);
}
- (void)ack:(BOOL)ok {
    if (!_saving)return;
    _saving=NO;
    _capture.editable=YES;
    if(ok)_capture.stringValue=@"";
    [self feedback:ok?@"已存入收集箱 ✓":@"保存失败，内容已保留"];
    if(_panel.isVisible)[_panel makeFirstResponder:_capture];
}
- (void)activate:(PBHit *)button {
    if([button.route isEqual:@"copy"]){
        NSPasteboard *pb=NSPasteboard.generalPasteboard;
        [pb clearContents];
        [self feedback:[pb setString:button.value forType:NSPasteboardTypeString]?@"已复制交接摘要 ✓":@"复制失败"];
    } else if([button.route isEqual:@"add"]) {
        [self submit:nil];
    } else {
        [self dismiss];PBDispatch(button.route,button.value);
    }
}
- (BOOL)control:(NSControl *)control textView:(NSTextView *)view doCommandBySelector:(SEL)cmd {
    if(cmd==@selector(cancelOperation:)){[self dismiss];return YES;}
    return NO;
}
- (void)dismiss {
    if(_outsideMonitor)[NSEvent removeMonitor:_outsideMonitor];
    if(_localMonitor)[NSEvent removeMonitor:_localMonitor];
    _outsideMonitor=nil;_localMonitor=nil;
    [_panel orderOut:nil];
    [_item.button highlight:NO];
}
- (void)position {
    NSStatusBarButton *b=_item.button;
    NSScreen *screen=b.window.screen?:NSScreen.mainScreen;
    NSRect safe=screen.visibleFrame;
    NSRect rect=[b.window convertRectToScreen:[b convertRect:b.bounds toView:nil]];
    CGFloat x=NSMidX(rect)-width/2;
    CGFloat y=MIN(NSMinY(rect),NSMaxY(safe))-height-6;
    x=MAX(NSMinX(safe)+8,MIN(x,NSMaxX(safe)-width-8));
    y=MAX(NSMinY(safe)+8,y);
    [_panel setFrameOrigin:NSMakePoint(round(x),round(y))];
}
- (void)present {
    [self prepare];
    [self render];
    [self position];
    BOOL fade=!NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion;
    _panel.alphaValue=fade?0:1;
    [_item.button highlight:YES];
    [_panel makeKeyAndOrderFront:nil];
    [_panel makeFirstResponder:_capture];
    if(fade)[NSAnimationContext runAnimationGroup:^(NSAnimationContext *ctx){
        ctx.duration=.10;
        ctx.timingFunction=[CAMediaTimingFunction functionWithName:kCAMediaTimingFunctionEaseOut];
        self.panel.animator.alphaValue=1;
    } completionHandler:nil];
    NSEventMask clicks=NSEventMaskLeftMouseDown|NSEventMaskRightMouseDown|NSEventMaskOtherMouseDown;
    __weak PBController *weak=self;
    _outsideMonitor=[NSEvent addGlobalMonitorForEventsMatchingMask:clicks handler:^(NSEvent *e){[weak dismiss];}];
    _localMonitor=[NSEvent addLocalMonitorForEventsMatchingMask:clicks|NSEventMaskKeyDown handler:^NSEvent*(NSEvent *e){
        if(e.type==NSEventTypeKeyDown){
            if(e.window==weak.panel && e.keyCode==53 && ![(NSTextView *)weak.capture.currentEditor hasMarkedText]){[weak dismiss];return nil;}
        } else if(e.window!=weak.panel && e.window!=weak.item.button.window){[weak dismiss];}
        return e;
    }];
}
- (void)menuAction:(NSMenuItem *)entry {
    PBDispatch(entry.representedObject,@"");
}
- (void)toggle:(id)sender {
    if(NSApp.currentEvent.type==NSEventTypeRightMouseDown || (NSApp.currentEvent.modifierFlags&NSEventModifierFlagControl)){
        [self dismiss];
        NSMenu *menu=[[NSMenu alloc] initWithTitle:@"PlanBuoy"];
        for (NSArray *entry in @[@[@"打开工作台",@"open"],@[@"偏好设置…",@"settings"],@[@"退出 PlanBuoy",@"quit"]]){
            if([entry[1] isEqual:@"quit"])[menu addItem:NSMenuItem.separatorItem];
            NSMenuItem *m=[menu addItemWithTitle:entry[0] action:@selector(menuAction:) keyEquivalent:@""];
            m.target=self;m.representedObject=entry[1];
        }
        [menu popUpMenuPositioningItem:nil atLocation:NSMakePoint(0,_item.button.isFlipped?_item.button.bounds.size.height:0) inView:_item.button];
    } else if(_panel.isVisible)[self dismiss];
    else [self present];
}
@end

void pbStart(void) {
    dispatch_async(dispatch_get_main_queue(),^{
        controller=[PBController new];
        controller.state=pending;
    });
}
void pbToggle(void) {
    dispatch_async(dispatch_get_main_queue(),^{
        if (controller.panel.isVisible) [controller dismiss];
        else [controller present];
    });
}
void pbUpdate(const char *data) {
    @autoreleasepool {
        NSData *bytes=[NSData dataWithBytes:data length:strlen(data)];
        NSDictionary *snapshot=[NSJSONSerialization JSONObjectWithData:bytes options:0 error:nil];
        if(![snapshot isKindOfClass:NSDictionary.class])return;
        dispatch_async(dispatch_get_main_queue(),^{
            pending=snapshot;
            controller.state=snapshot;
        });
    }
}
void pbAck(int ok) {
    dispatch_async(dispatch_get_main_queue(),^{[controller ack:ok];});
}

int pbCanQuit(void) {
    if (!controller.saving && !controller.capture.stringValue.length && !controller.capture.currentEditor.string.length) return 1;
    [controller present];
    [controller feedback:@"请先保存或清空速览输入"];
    return 0;
}
