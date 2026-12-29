package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"io"
	"log"
	"net"
	"os"
	"path/filepath"
	"time"
)

type agentRequest struct {
	ContinuationVersion *int64  `json:"continuationVersion,omitempty"`
	From                string  `json:"from,omitempty"`
	FromVersion         int64   `json:"fromVersion,omitempty"`
	Project             string  `json:"project,omitempty"`
	Module              string  `json:"module"`
	Revision            string  `json:"revision"`
	Environment         string  `json:"environment"`
	Proof               string  `json:"proof"`
	Action              string  `json:"action"`
	Task                string  `json:"task"`
	Version             int64   `json:"version"`
	Agent               string  `json:"agent"`
	Status              string  `json:"status"`
	Note                string  `json:"note"`
	Next                string  `json:"next"`
	Key                 string  `json:"key,omitempty"`
	Session             string  `json:"session,omitempty"`
	Interrupt           string  `json:"interrupt,omitempty"`
	Title               string  `json:"title,omitempty"`
	Question            *string `json:"question,omitempty"`
	Reference           *string `json:"reference,omitempty"`
}
type agentReply struct {
	Result string `json:"result,omitempty"`
	Error  string `json:"error,omitempty"`
}

func socketFile(dir string) string { return filepath.Join(dir, "agent.sock") }

// A single request goes through the running workspace, including its save checks.
func (s *Store) serve(conn net.Conn) {
	defer conn.Close()
	conn.SetDeadline(time.Now().Add(10 * time.Second))
	var req agentRequest
	out := json.NewEncoder(conn)
	if err := json.NewDecoder(io.LimitReader(conn, 64<<10)).Decode(&req); err != nil || (!isKeyMove(req.Action) && req.Action != "start" && req.Action != "key-resume" && req.Action != "key-report" && req.Action != "report" && req.Action != "resume" && req.Action != "report-evidence" && req.Action != "reminders" && req.Action != "resume-task") {
		out.Encode(agentReply{Error: "无效的请求"})
		return
	}
	if req.Action == "resume-task" {
		if req.Task == "" {
			out.Encode(agentReply{Error: "请指定任务"})
			return
		}
		req.Action = "resume"
	}
	if req.Action == "report-evidence" {
		req.Action = "report"
	}
	reply, changed := s.handle(req)
	out.Encode(reply)
	if changed && s.changed != nil {
		s.changed()
	}
}
func (s *Store) start(dir string) net.Listener {
	file := socketFile(dir)
	if info, e := os.Lstat(file); e == nil && info.Mode()&os.ModeSocket != 0 {
		if c, err := net.DialTimeout("unix", file, time.Second); err == nil {
			c.Close()
			return nil
		}
		os.Remove(file)
	}
	l, e := net.Listen("unix", file)
	if e != nil {
		log.Println(e)
		return nil
	}
	if e = os.Chmod(file, 0600); e != nil {
		l.Close()
		log.Println(e)
		return nil
	}
	go func() {
		for {
			c, e := l.Accept()
			if e != nil {
				return
			}
			go s.serve(c)
		}
	}()
	return l
}
func agentCLI(dir string, args []string) error {
	r := agentRequest{Action: args[0]}
	fs := flag.NewFlagSet("PlanBuoy "+r.Action, flag.ContinueOnError)
	if isMove(r.Action) {
		fs.StringVar(&r.Key, "key", "", "已授权的稳定工程标识")
		fs.StringVar(&r.Project, "project", "", "项目名称")
		fs.StringVar(&r.Task, "task", "", "切换后的任务")
		fs.Int64Var(&r.Version, "version", 0, "目标最新版本")
		v := fs.Int64("continuation-version", -1, "接续版本，无记录传 0")
		r.ContinuationVersion = v
		if r.Action != "focus" {
			fs.StringVar(&r.From, "from", "", "离开任务")
			fs.Int64Var(&r.FromVersion, "from-version", 0, "离开任务最新版本")
		}
	}
	if r.Action == "start" || r.Action == "resume" || r.Action == "report" {
		fs.StringVar(&r.Key, "key", "", "已授权的稳定工程标识")
		fs.StringVar(&r.Session, "session", "", "独立会话标识")
		fs.StringVar(&r.Interrupt, "interrupt", "", "会话内插单标识")
		fs.StringVar(&r.Project, "project", "", "项目名称")
		if r.Action != "start" {
			fs.StringVar(&r.Task, "task", "", "任务编号")
		}
	}
	if r.Action == "report" {
		fs.StringVar(&r.Module, "module", "", "改动模块，与 revision 成对填写")
		fs.StringVar(&r.Revision, "revision", "", "代码版本或提交编号，区别于任务 version")
		fs.StringVar(&r.Environment, "environment", "", "本次验证通过的环境，例如模拟或实机")
		fs.StringVar(&r.Proof, "proof", "", "通过依据，需指定模块、版本和环境")

		fs.Int64Var(&r.Version, "version", 0, "resume 返回的 version")
		fs.StringVar(&r.Status, "status", "", "进行中、等我确认或已阻塞")
	}
	if r.Action == "start" {
		fs.StringVar(&r.Title, "title", "", "任务标题")
	}
	if r.Action == "start" || r.Action == "report" {
		fs.StringVar(&r.Agent, "agent", "", "智能体名称")
		fs.StringVar(&r.Note, "note", "", "已授权的进展摘要")
		fs.StringVar(&r.Next, "next", "", "下一步")
		fs.Func("question", "待决问题", func(value string) error { r.Question = &value; return nil })
		fs.Func("reference", "来源", func(value string) error { r.Reference = &value; return nil })
	}
	if e := fs.Parse(args[1:]); e != nil {
		if e == flag.ErrHelp {
			return nil
		}
		return e
	}
	if fs.NArg() != 0 {
		return fmt.Errorf("不支持额外参数")
	}
	var blank bool
	fs.Visit(func(f *flag.Flag) {
		switch f.Name {
		case "key", "session", "interrupt", "project", "task":
			blank = blank || f.Value.String() == ""
		}
	})
	if isMove(r.Action) && (r.Key == "" || *r.ContinuationVersion < 0) {
		return fmt.Errorf("必须指定工程键与接续版本")
	}
	if blank || (r.Key == "" && (r.Session != "" || r.Interrupt != "" || r.Action == "start" || r.Question != nil || r.Reference != nil)) {
		return fmt.Errorf("请指定有效的工程键及定位参数")
	}
	if r.Key != "" && r.Action != "start" {
		r.Action = "key-" + r.Action
	}
	// Older clients silently ignore extra resume fields. Fail closed there.
	if r.Action == "resume" && r.Task != "" {
		r.Action = "resume-task"
	}
	// 0.4 rejects unknown operations before saving, but silently drops extra fields.
	if r.Action == "report" && (r.Module != "" || r.Revision != "" || r.Environment != "" || r.Proof != "") {
		r.Action = "report-evidence"
	}
	c, e := net.DialTimeout("unix", socketFile(dir), time.Second)
	if e != nil {
		return fmt.Errorf("未送达，请先打开 PlanBuoy 0.9.2 隔离预览")
	}
	defer c.Close()
	c.SetDeadline(time.Now().Add(12 * time.Second))
	if e = json.NewEncoder(c).Encode(r); e != nil {
		return e
	}
	var reply agentReply
	if e = json.NewDecoder(io.LimitReader(c, 2<<20)).Decode(&reply); e != nil {
		return e
	}
	if reply.Error != "" {
		if r.Action == "report-evidence" && reply.Error == "无效的请求" {
			return fmt.Errorf("旧版客户端不支持版本证据，请先打开 PlanBuoy 0.5 或更新版本")
		}
		return fmt.Errorf("%s", reply.Error)
	}
	fmt.Println(reply.Result)
	return nil
}

// The path follows the running bundle, including when the .app is moved.
func (s *Store) CLIPath() (string, error) { return os.Executable() }
