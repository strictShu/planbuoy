// AppKit assertions for the temporary test executable only, never linked into releases.
static __weak NSWindow *workspaceWindow;
static NSInteger sampleNumber;
static int activations;
static void afterUI(dispatch_block_t action) {
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 350*NSEC_PER_MSEC), dispatch_get_main_queue(), action);
}
static NSString *outputFile(NSString *name) {
    return [@(getenv("PLANBUOY_TEST_DIR")) stringByAppendingPathComponent:name];
}
static void saveView(NSView *v, NSString *name) {
    [v layoutSubtreeIfNeeded];
    NSBitmapImageRep *rep=[v bitmapImageRepForCachingDisplayInRect:v.bounds];
    [v cacheDisplayInRect:v.bounds toBitmapImageRep:rep];
    [[rep representationUsingType:NSBitmapImageFileTypePNG properties:@{}] writeToFile:outputFile(name) atomically:YES];
}
static void sample(NSString *name) {
    for (NSWindow *w in NSApp.windows) if(w.visible && [w.title hasPrefix:@"PlanBuoy ·"])workspaceWindow=w;
    NSStatusBarButton *b=controller.item.button;
    NSDictionary *trace=@{@"title":b.title, @"tip":b.toolTip, @"active":@(NSApp.active),
        @"activated":@(activations), @"visible":@(workspaceWindow.visible), @"key":@(workspaceWindow.keyWindow),
        @"panel":@(controller.panel.visible), @"count":controller.state[@"counts"][0],
        @"width":@(b.bounds.size.width), @"task":controller.state[@"main"][@"id"]};
    [[NSJSONSerialization dataWithJSONObject:trace options:0 error:nil] writeToFile:outputFile(name) atomically:YES];
}
// Capture focus when the new workspace first receives it. Another app may
// acquire focus before a fixed-delay sample. Keep a timeout for failures.
static void sampleOpened(int retries) {
    NSWindow *key = NSApp.keyWindow;
    if ((key.visible && [key.title hasPrefix:@"PlanBuoy ·"]) || retries <= 0) {
        sample(@"open.json");
        return;
    }
    dispatch_after(dispatch_time(DISPATCH_TIME_NOW, 20*NSEC_PER_MSEC),
                   dispatch_get_main_queue(), ^{ sampleOpened(retries-1); });
}
static void observeUpdate(void) {
    if(!controller || !controller.state) return;
    NSInteger step=++sampleNumber;
    if(step==1) {
        for(NSWindow *w in NSApp.windows) if([w.title hasPrefix:@"PlanBuoy ·"]) workspaceWindow=w;
        if (!workspaceWindow) {
            --sampleNumber;
            afterUI(^{observeUpdate();});
            return;
        }
        [workspaceWindow performClose:nil];
        [NSApp hide:nil];
        [NSNotificationCenter.defaultCenter addObserverForName:NSApplicationDidBecomeActiveNotification
            object:NSApp queue:nil usingBlock:^(NSNotification *n){ activations++; }];
    }
    afterUI(^{
        sample([NSString stringWithFormat:@"%ld.json",(long)step]);
        if(step!=3) return;
        [controller present];
        afterUI(^{
            for (NSString *theme in @[@"light", @"dark"]) {
                NSMutableDictionary *view=[controller.state mutableCopy];
                view[@"theme"]=theme;
                controller.state=view;
                saveView(controller.panel.contentView,[theme stringByAppendingString:@".png"]);
            }
            for(NSView *v in controller.stack.subviews) {
                if([v isKindOfClass:PBHit.class] && [v.accessibilityLabel isEqual:@"查看待确认任务"]) {
                    PBHit *link=(PBHit*)v;
                    NSString *target=[NSString stringWithFormat:@"%@ %@",link.route,link.value];
                    [target writeToFile:outputFile(@"single") atomically:YES encoding:NSUTF8StringEncoding error:nil];
                }
            }
            for(NSView *v in controller.stack.subviews) {
                if(![v isKindOfClass:PBHit.class])continue;
                PBHit *hit=(PBHit*)v;
                if(![hit.accessibilityLabel hasPrefix:@"查看待确认任务 · "])continue;
                NSString *route=[NSString stringWithFormat:@"%@ %@",hit.route,hit.value];
                [route writeToFile:outputFile(@"route") atomically:YES encoding:NSUTF8StringEncoding error:nil];
                [controller activate:hit];
                sampleOpened(150);
                return;
            }
        });
    });
}
