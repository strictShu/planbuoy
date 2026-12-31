package knowledge

import (
	"strings"
	"testing"
)

const sampleSource = "---\ntitle: 首版验收\nslug: sample-v1\n---\n## 能力\n|名称|范围|\n|---|---|\n|首页|查看[示例](./资料.md)|\n|计划|原文标记|\n## 其他\n备注\n"

func TestKnowledgeTable(t *testing.T) {
	v, e := ReadTable([]byte(sampleSource), "sample-v1", "能力")
	if e != nil || len(v.Rows) != 2 || v.Rows[0].Line != 8 || v.Rows[0].Text != "查看[示例](./资料.md)" {
		t.Fatal(e, v)
	}
	for _, s := range []string{
		sampleSource + "## 能力\n", strings.Replace(sampleSource, "## 能力", "### 能力", 1),
		strings.Replace(sampleSource, "计划", "首页", 1), strings.Replace(sampleSource, "sample-v1", "foreign", 1),
		strings.Replace(sampleSource, "原文标记", "错误|表格", 1), strings.Replace(sampleSource, "首页", "/private", 1),
		strings.Replace(sampleSource, "## 能力", "~~~\n## 能力\n~~~", 1),
	} {
		if _, e = ReadTable([]byte(s), "sample-v1", "能力"); e == nil {
			t.Fatal("ambiguous source")
		}
	}
	for _, path := range []string{"/doc.md", "../doc.md", "x/../doc.md", ".private/doc.md", "doc.txt", "http://example.com/a.md"} {
		if ValidLocation(path, "sample-v1", "能力") {
			t.Fatal(path)
		}
	}
}
