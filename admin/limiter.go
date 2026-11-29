package admin

import (
	"sync"
	"time"
)

// MaxCodeAttempts wrong room codes per IP address within CodeWindow; after that the address has
// to wait until the oldest attempt is older than the window.
const (
	MaxCodeAttempts = 5
	CodeWindow      = time.Minute
)

// attemptLimiter counts failed attempts per key (an IP address) in a sliding window.
type attemptLimiter struct {
	mu       sync.Mutex
	max      int
	window   time.Duration
	attempts map[string][]time.Time
}

func newLimiter(max int, window time.Duration) *attemptLimiter {
	return &attemptLimiter{max: max, window: window, attempts: map[string][]time.Time{}}
}

func (l *attemptLimiter) recent(key string, now time.Time) []time.Time {
	kept := l.attempts[key][:0]
	for _, t := range l.attempts[key] {
		if now.Sub(t) < l.window {
			kept = append(kept, t)
		}
	}
	if len(kept) == 0 {
		delete(l.attempts, key)
	} else {
		l.attempts[key] = kept
	}
	return kept
}

// Wait returns how long key still has to wait; 0 means it may try.
func (l *attemptLimiter) Wait(key string, now time.Time) time.Duration {
	l.mu.Lock()
	defer l.mu.Unlock()
	recent := l.recent(key, now)
	if len(recent) < l.max {
		return 0
	}
	return recent[len(recent)-l.max].Add(l.window).Sub(now)
}

// Fail records a failed attempt and returns how long key has to wait now.
func (l *attemptLimiter) Fail(key string, now time.Time) time.Duration {
	l.mu.Lock()
	l.attempts[key] = append(l.recent(key, now), now)
	l.mu.Unlock()
	return l.Wait(key, now)
}

// CodeWait returns how long an IP address has to wait before it may try a room code again.
func (s *Store) CodeWait(ip string) time.Duration {
	return s.codes.Wait(ip, time.Now())
}

// CodeFailed records a wrong room code from an IP address and returns how long it has to wait.
func (s *Store) CodeFailed(ip string) time.Duration {
	return s.codes.Fail(ip, time.Now())
}
