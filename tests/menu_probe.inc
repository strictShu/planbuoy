// AppKit assertions for the temporary test executable only, never linked into releases.
static __weak NSWindow *workspaceWindow;
static NSInteger initialVersion;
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
    NSMutableArray *labels=[NSMutableArray array];
    for (NSView *v in controller.stack.subviews) {
        if ([v isKindOfClass:NSTextField.class] && v!=controller.capture && !v.hidden)
            [labels addObject:((NSTextField *)v).stringValue];
    }
    NSDictionary *trace=@{@"title":b.title, @"tip":b.toolTip?:@"", @"label":b.accessibilityLabel?:@"",
        @"labels":labels, @"panelChanges":@(panelChanges), @"active":@(NSApp.active),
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
    static NSInteger sampleNumber;
    NSInteger version=[controller.state[@"version"] integerValue];
    if (!initialVersion) initialVersion=version;
    NSInteger step=version-initialVersion+1;
    if (step<=sampleNumber) return;
    sampleNumber=step;
    if(step==1) {
        for(NSWindow *w in NSApp.windows) if([w.title hasPrefix:@"PlanBuoy ·"]) workspaceWindow=w;
        // Finish the initial foreground launch before measuring background reports.
        if (!workspaceWindow.visible || !workspaceWindow.keyWindow || !NSApp.active) {
            sampleNumber=0;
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
        if (step==4) {
            for (NSView *v in controller.stack.subviews) {
                if (![v isKindOfClass:PBHit.class]) continue;
                PBHit *hit=(PBHit *)v;
                if (![hit.route isEqual:@"task"] || ![hit.value isEqual:@"test-B4"]) continue;
                NSString *route=[NSString stringWithFormat:@"%@ %@",hit.route,hit.value];
                [route writeToFile:outputFile(@"route") atomically:YES encoding:NSUTF8StringEncoding error:nil];
                [controller activate:hit];
                sampleOpened(150);
                return;
            }
        }
        if(step!=3) return;
        [controller present];
        afterUI(^{
            for (NSString *theme in @[@"light", @"dark"]) {
                NSMutableDictionary *view=[controller.state mutableCopy];
                view[@"theme"]=theme;
                controller.state=view;
                saveView(controller.panel.contentView,[theme stringByAppendingString:@".png"]);
            }
            for (NSView *v in controller.stack.subviews) {
                if (![v isKindOfClass:PBHit.class]) continue;
                PBHit *link=(PBHit *)v;
                if (![link.route isEqual:@"review"] || ![link.value isEqual:@"test-B4"]) continue;
                NSString *target=[NSString stringWithFormat:@"%@ %@",link.route,link.value];
                [target writeToFile:outputFile(@"single") atomically:YES encoding:NSUTF8StringEncoding error:nil];
            }
            sample(@"presented.json");
        });
    });
}
