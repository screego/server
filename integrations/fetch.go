// Package integrations fetches external data for the room displays: room calendars (iCal),
// weather (Open-Meteo) and news from SharePoint (Microsoft Graph).
package integrations

import (
	"context"
	"encoding/json"
	"fmt"
	"io"
	"net/http"
	"sync"
	"time"
)

var client = &http.Client{Timeout: 15 * time.Second}

const maxBody = 5 << 20

func get(ctx context.Context, url string, headers map[string]string) ([]byte, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, url, nil)
	if err != nil {
		return nil, err
	}
	req.Header.Set("User-Agent", "RoomCast")
	for k, v := range headers {
		req.Header.Set(k, v)
	}
	return do(req)
}

func do(req *http.Request) ([]byte, error) {
	resp, err := client.Do(req)
	if err != nil {
		return nil, err
	}
	defer resp.Body.Close()
	body, err := io.ReadAll(io.LimitReader(resp.Body, maxBody))
	if err != nil {
		return nil, err
	}
	if resp.StatusCode >= 300 {
		return nil, fmt.Errorf("%s returned %s: %s", req.URL.Host, resp.Status, truncate(string(body), 300))
	}
	return body, nil
}

func getJSON(ctx context.Context, url string, headers map[string]string, target interface{}) error {
	body, err := get(ctx, url, headers)
	if err != nil {
		return err
	}
	return json.Unmarshal(body, target)
}

func truncate(s string, n int) string {
	if len(s) > n {
		return s[:n] + "…"
	}
	return s
}

// cache keeps one value per key for a limited time. Failed fetches are cached shortly
// so a broken integration does not hammer the external service.
type cache[T any] struct {
	mu      sync.Mutex
	entries map[string]cacheEntry[T]
}

type cacheEntry[T any] struct {
	value   T
	err     error
	expires time.Time
}

func newCache[T any]() *cache[T] {
	return &cache[T]{entries: map[string]cacheEntry[T]{}}
}

func (c *cache[T]) get(key string, ttl time.Duration, fetch func() (T, error)) (T, error) {
	c.mu.Lock()
	entry, ok := c.entries[key]
	c.mu.Unlock()
	if ok && time.Now().Before(entry.expires) {
		return entry.value, entry.err
	}
	value, err := fetch()
	if err != nil {
		ttl = time.Minute
	}
	c.mu.Lock()
	c.entries[key] = cacheEntry[T]{value: value, err: err, expires: time.Now().Add(ttl)}
	c.mu.Unlock()
	return value, err
}

func (c *cache[T]) clear() {
	c.mu.Lock()
	c.entries = map[string]cacheEntry[T]{}
	c.mu.Unlock()
}
