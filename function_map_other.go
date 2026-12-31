//go:build !darwin

package main

func (*Store) FunctionMap(project string) FunctionMapView {
	return emptyFunctionMap(project)
}
