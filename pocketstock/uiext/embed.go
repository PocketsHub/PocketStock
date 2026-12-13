// Package uiext embeds the PocketStock dashboard extension.
package uiext

import (
	"embed"
	"io/fs"
)

//go:embed all:files
var embedded embed.FS

// FS is the extension root (main.js, lib/, pages/, i18n/, style.css).
var FS, _ = fs.Sub(embedded, "files")
