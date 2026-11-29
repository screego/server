package integrations

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"sync"
	"time"

	"github.com/Innovits/RoomCast/admin"
)

// NewsItem is a news post from a SharePoint site.
type NewsItem struct {
	Title       string    `json:"title"`
	Description string    `json:"description"`
	URL         string    `json:"url"`
	Date        time.Time `json:"date"`
}

type graphToken struct {
	value   string
	expires time.Time
}

var (
	tokenMu sync.Mutex
	tokens  = map[string]graphToken{}
	news    = newCache[[]NewsItem]()
)

// graphAccessToken gets an app-only token for Microsoft Graph (client credentials flow).
func graphAccessToken(ctx context.Context, s admin.SharePointSettings) (string, error) {
	key := s.TenantID + "|" + s.ClientID + "|" + s.ClientSecret
	tokenMu.Lock()
	cached, ok := tokens[key]
	tokenMu.Unlock()
	if ok && time.Now().Before(cached.expires) {
		return cached.value, nil
	}

	form := url.Values{
		"client_id":     {s.ClientID},
		"client_secret": {s.ClientSecret},
		"scope":         {"https://graph.microsoft.com/.default"},
		"grant_type":    {"client_credentials"},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost,
		"https://login.microsoftonline.com/"+url.PathEscape(s.TenantID)+"/oauth2/v2.0/token", strings.NewReader(form.Encode()))
	if err != nil {
		return "", err
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	body, err := do(req)
	if err != nil {
		return "", fmt.Errorf("sign in at Microsoft failed (check tenant ID, client ID and secret): %w", err)
	}
	var t struct {
		AccessToken string `json:"access_token"`
		ExpiresIn   int    `json:"expires_in"`
	}
	if err := json.Unmarshal(body, &t); err != nil || t.AccessToken == "" {
		return "", errors.New("Microsoft did not return an access token")
	}
	tokenMu.Lock()
	tokens[key] = graphToken{value: t.AccessToken, expires: time.Now().Add(time.Duration(t.ExpiresIn-120) * time.Second)}
	tokenMu.Unlock()
	return t.AccessToken, nil
}

// News returns the latest news posts of the configured SharePoint site (cached for 10 minutes).
func News(ctx context.Context, s admin.SharePointSettings) ([]NewsItem, error) {
	key := s.TenantID + "|" + s.ClientID + "|" + s.SiteURL + "|" + fmt.Sprint(s.MaxItems)
	return news.get(key, 10*time.Minute, func() ([]NewsItem, error) {
		return fetchNews(ctx, s)
	})
}

func fetchNews(ctx context.Context, s admin.SharePointSettings) ([]NewsItem, error) {
	token, err := graphAccessToken(ctx, s)
	if err != nil {
		return nil, err
	}
	headers := map[string]string{"Authorization": "Bearer " + token, "Accept": "application/json"}

	site, err := url.Parse(s.SiteURL)
	if err != nil {
		return nil, err
	}
	sitePath := strings.TrimRight(site.Path, "/")
	siteRef := site.Host
	if sitePath != "" {
		siteRef += ":" + sitePath + ":"
	}
	var siteInfo struct {
		ID string `json:"id"`
	}
	if err := getJSON(ctx, "https://graph.microsoft.com/v1.0/sites/"+siteRef, headers, &siteInfo); err != nil {
		return nil, fmt.Errorf("SharePoint site not found or no access (permission Sites.Read.All or Sites.Selected): %w", err)
	}

	var pages struct {
		Value []struct {
			Title         string    `json:"title"`
			Description   string    `json:"description"`
			WebURL        string    `json:"webUrl"`
			PromotionKind string    `json:"promotionKind"`
			Created       time.Time `json:"createdDateTime"`
		} `json:"value"`
	}
	pagesURL := "https://graph.microsoft.com/v1.0/sites/" + url.PathEscape(siteInfo.ID) +
		"/pages/microsoft.graph.sitePage?$select=title,description,webUrl,promotionKind,createdDateTime&$top=100"
	if err := getJSON(ctx, pagesURL, headers, &pages); err != nil {
		return nil, fmt.Errorf("could not read the pages of the site: %w", err)
	}

	items := []NewsItem{}
	for _, p := range pages.Value {
		if p.PromotionKind != "newsPost" {
			continue
		}
		items = append(items, NewsItem{Title: p.Title, Description: p.Description, URL: p.WebURL, Date: p.Created})
	}
	sort.Slice(items, func(i, j int) bool { return items[i].Date.After(items[j].Date) })
	if len(items) > s.MaxItems {
		items = items[:s.MaxItems]
	}
	return items, nil
}
