package main

import (
	"fmt"
	"os"
	"os/exec"
	"strings"
	"testing"
	"time"
)

// A child nobody waits for stays in the process table until hibi quits.
func TestOpenInBrowserLeavesNoProcess(t *testing.T) {
	openInBrowser("/nonexistent-hibi-test") // `open` fails at once, and opens nothing
	defunct := func() bool {
		out, err := exec.Command("/bin/ps", "-axo", "ppid=,stat=").Output()
		if err != nil {
			t.Fatal(err)
		}
		for _, line := range strings.Split(string(out), "\n") {
			if f := strings.Fields(line); len(f) == 2 && f[0] == fmt.Sprint(os.Getpid()) && strings.HasPrefix(f[1], "Z") {
				return true
			}
		}
		return false
	}
	time.Sleep(time.Second) // long enough for `open` to have ended
	if defunct() {
		t.Fatal("the finished process is still there")
	}
}
