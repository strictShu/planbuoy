package main

import (
	"crypto/sha256"
	"embed"
	"fmt"
	"log"
	"os"
	"path/filepath"
	"runtime"
	"strings"

	"github.com/wailsapp/wails/v3/pkg/application"
	"github.com/wailsapp/wails/v3/pkg/events"
)

//go:embed all:dist
var files embed.FS

const emptyWorkspace = `{"allowCLI":true,"allowTasks":true,"tasks":[],"projects":[],"focus":"","logs":[],"plans":[],"links":{},"modules":{},"theme":"system","continuity":{"projects":{},"current":"","stack":[]}}`

func main() {
	dir, err := os.UserConfigDir()
	if err != nil {
		log.Fatal(err)
	}
	dir = filepath.Join(dir, "PlanBuoy Preview 0.9.2")
	id := "app.planbuoy.preview.mac092"
	if test := os.Getenv("PLANBUOY_TEST_DIR"); test != "" {
		// Only existing temporary directories can override the isolated preview.
		resolved, e := filepath.EvalSymlinks(test)
		if e != nil || !filepath.IsAbs(test) {
			log.Fatal("测试目录无效")
		}
		allowed := false
		for _, base := range []string{"/tmp", os.TempDir()} {
			if root, e := filepath.EvalSymlinks(base); e == nil && strings.HasPrefix(resolved, root+string(os.PathSeparator)) {
				allowed = true
			}
		}
		if !allowed {
			log.Fatal("测试库必须位于独立临时目录")
		}
		dir = resolved
	}
	// One instance per isolated data root, including disposable homes.
	id += fmt.Sprintf(".t%x", sha256.Sum256([]byte(dir)))[:15]
	if info, e := os.Lstat(dir); e == nil && info.Mode()&os.ModeSymlink != 0 {
		log.Fatal("预览目录不能是符号链接")
	}
	for _, file := range []string{"planbuoy.db", "preview.db", "agent.sock"} {
		if info, e := os.Lstat(filepath.Join(dir, file)); e == nil && info.Mode()&os.ModeSymlink != 0 {
			log.Fatal("预览文件不能是符号链接")
		}
	}
	if len(os.Args) == 3 && os.Args[1] == "resume" && os.Args[2] == "--knowledge-local" {
		if !runKnowledge(dir) {
			os.Exit(1)
		}
		return
	}
	if len(os.Args) > 1 && (isMove(os.Args[1]) || os.Args[1] == "start" || os.Args[1] == "resume" || os.Args[1] == "report" || os.Args[1] == "reminders") {
		if err := agentCLI(dir, os.Args[1:]); err != nil {
			log.Fatal(err)
		}
		return
	}
	store, err := openStore(dir)
	if err != nil {
		log.Fatal(err)
	}
	defer store.db.Close()
	// The preview never imports preview.db or attaches to a production workspace.
	store.preview = ""
	// The menu refresh below reads the full snapshot. Only inspect the
	// initial row here, so a populated workspace is not copied twice.
	var empty bool
	err = store.db.QueryRow("SELECT version=0 AND data='' FROM workspace WHERE id=1").Scan(&empty)
	if err != nil {
		log.Fatal(err)
	}
	if empty {
		if err = store.Save(emptyWorkspace, 0); err != nil {
			log.Fatal(err)
		}
	}
	d := &Desktop{store: store}
	show := func() { go d.open(destination{Kind: "restore"}) }
	app := application.New(application.Options{
		Name: "PlanBuoy Preview 0.9.2", Description: "续行 · 隔离样例",
		Assets:         application.AssetOptions{Handler: application.BundledAssetFileServer(files)},
		Services:       []application.Service{application.NewService(store), application.NewService(d)},
		SingleInstance: &application.SingleInstanceOptions{UniqueID: id, OnSecondInstanceLaunch: func(application.SecondInstanceData) { show() }},
		ShouldQuit:     d.shouldQuit,
	})
	d.app = app
	store.copy = app.Clipboard.SetText
	if runtime.GOOS == "darwin" {
		app.Event.OnApplicationEvent(events.Mac.ApplicationShouldHandleReopen, func(*application.ApplicationEvent) { show() })
		bar := app.NewMenu()
		bar.AddRole(application.AppMenu)
		actions := bar.AddSubmenu("任务")
		actions.Add("菜单栏速览").SetAccelerator("CmdOrCtrl+Shift+j").OnClick(func(*application.Context) { toggleStatus() })
		actions.Add("快速记录…").SetAccelerator("CmdOrCtrl+n").OnClick(func(*application.Context) { go d.open(destination{Kind: "capture"}) })
		actions.Add("搜索任务…").SetAccelerator("CmdOrCtrl+k").OnClick(func(*application.Context) { go d.open(destination{Kind: "search"}) })
		actions.AddSeparator()
		actions.Add("关闭窗口").SetAccelerator("CmdOrCtrl+w").OnClick(func(*application.Context) { d.requestClose(false) })
		bar.AddRole(application.EditMenu)
		bar.AddRole(application.WindowMenu)
		app.Menu.Set(bar)
		installStatus(app, d)
	}
	store.changed = d.refresh
	app.Event.OnApplicationEvent(events.Common.ApplicationStarted, func(*application.ApplicationEvent) {
		if runtime.GOOS == "darwin" && store.start(dir) == nil {
			log.Print("CLI 未启动")
		}
		d.refresh()
		if os.Getenv("PLANBUOY_BACKGROUND") != "1" {
			show()
		}
	})
	if err := app.Run(); err != nil {
		log.Fatal(err)
	}
}
