package util

import "testing"

// Fixtures are deliberately **not** the current release. This file belongs to a patch that is rebased onto
// every upstream bump; a fixture carrying the release number has to be edited on each one, and the day nobody
// edits it the test still passes — it only checks internal consistency — while reading as a claim about the
// release it names. A made-up version tests exactly the same transformation and never goes stale.

func TestLocalVersion(t *testing.T) {
	for _, tc := range []struct {
		in, want string
	}{
		{"1.2.3", "1.2.3-pp"},
		{"1.2.3-pp", "1.2.3-pp"},
		{"1.2.3-dev.1717171717", "1.2.3-dev.1717171717-pp"},
		{"", ""},
	} {
		if got := localVersion(tc.in); got != tc.want {
			t.Errorf("localVersion(%q) = %q, want %q", tc.in, got, tc.want)
		}
	}
}

func TestBaseVersion(t *testing.T) {
	orig := Version
	defer func() { Version = orig }()

	Version = "1.2.3-pp"
	if got := BaseVersion(); got != "1.2.3" {
		t.Errorf("BaseVersion() = %q, want %q", got, "1.2.3")
	}

	Version = "1.3.0"
	if got := BaseVersion(); got != "1.3.0" {
		t.Errorf("BaseVersion() = %q, want %q", got, "1.3.0")
	}
}
