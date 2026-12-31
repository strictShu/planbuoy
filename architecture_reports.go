package main

// Only display metadata crosses the Wails bridge. A blank date hides the
// entire group, including on unsupported platforms and unpaired projects.
type ArchitectureReportInfo struct {
	GeneratedAt string `json:"generatedAt"`
}
