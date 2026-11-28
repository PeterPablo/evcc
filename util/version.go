package util

import (
	"runtime"
	"strings"
)

const DevVersion = "0.0.0"

// LocalSuffix marks a binary built from our checkout; the GUI, the API and the log show it
const LocalSuffix = "-pp"

var (
	// Version of executable
	Version = DevVersion

	// Commit of executable
	Commit = ""
)

func init() {
	Version = localVersion(Version)
}

// localVersion tags a release version with the local build marker
func localVersion(v string) string {
	if v == "" || strings.HasSuffix(v, LocalSuffix) {
		return v
	}

	return v + LocalSuffix
}

// BaseVersion returns the upstream version, without the local build marker
func BaseVersion() string {
	return strings.TrimSuffix(Version, LocalSuffix)
}

// FormattedVersion returns the version, untagged builds carry a build timestamp
func FormattedVersion() string {
	return Version
}

// System returns the operating system and architecture
func System() string {
	return runtime.GOOS + "/" + runtime.GOARCH
}
