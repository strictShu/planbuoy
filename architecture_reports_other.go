//go:build !darwin

package main

func (*Store) ArchitectureReports(project string) ArchitectureReportInfo {
	return ArchitectureReportInfo{}
}

func (*Store) OpenArchitectureReport(project, kind string) bool { return false }
