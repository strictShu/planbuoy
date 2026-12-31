# PlanBuoy 续行

[简体中文](README.zh-CN.md) · macOS preview 0.9.2

PlanBuoy keeps a local record of where you stopped, what you verified, and what to do next. When you switch from Codex to Claude Code, the next agent can pick up the same task through the desktop app’s CLI.

- Import a Markdown plan and link its steps to tasks.
- Record the revision, environment, and test results for each change.
- Pause a task for an interruption and return to it when the interruption clears.
- Check the macOS menu bar for decisions waiting on you.

## Build and run

Use macOS 13 or later with Xcode Command Line Tools, Go 1.27.4 and Node.js 24 or 26. The preview UI is in Chinese.

```sh
npm ci
./package-mac.sh
open "build/PlanBuoy Preview 0.9.2.app"
```

The script builds the Vue frontend, embeds it in the Go executable and ad hoc signs the app for your Mac.

## Try a handoff

Create a task and set it as the main task (主线). Keep the app running and read the current task from a terminal.

```sh
PB="./build/PlanBuoy Preview 0.9.2.app/Contents/MacOS/PlanBuoy"
"$PB" resume
```

Use the returned task ID and version in place of TASK and VERSION. Report what you actually checked, then run `resume` from the next session.

```sh
"$PB" report --task TASK --version VERSION --agent Codex \
  --status "进行中" --note "Reviewed the import flow" --next "Test an empty file"
"$PB" resume
```

The preview enables local CLI access by default. Processes running under your macOS account can read and update task summaries while the app is running. You can disable access in Preferences (偏好设置). The workspace lives in `~/Library/Application Support/PlanBuoy Preview 0.9.2/`.

## Development

Start in `src/features/<feature>/` for UI changes. For example, the handoff UI lives in `src/features/continuity/` and its interruption and return rules live in `internal/continuity/`.

| Responsibility | Location |
| --- | --- |
| App composition and lifecycle | `src/App.vue`, `src/app/` |
| Shared state and save transactions | `src/stores/` |
| Vue calls to the desktop app | `src/services/desktop.ts` |
| Wails, CLI and native menu entry points | Go and platform files at the repository root |
| Menu bar work summaries | `internal/menu/` |
| Handoffs, evidence, knowledge and input validation | `internal/continuity/`, `internal/evidence/`, `internal/knowledge/`, `internal/validation/` |
| SQLite snapshots | `internal/storage/` |

Run `npm run dev` for a browser preview with separate local storage. Build the frontend before running Go tests because the Go package embeds `dist/`.

```sh
npm test
npm run build
go test ./...
```

## License

PlanBuoy is available under the [MIT License](LICENSE). Third-party components retain their respective licenses.
