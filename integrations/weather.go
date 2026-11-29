package integrations

import (
	"context"
	"fmt"
	"net/url"
	"time"
)

// Place is a result of the geocoding search.
type Place struct {
	Name      string  `json:"name"`
	Region    string  `json:"region"`
	Country   string  `json:"country"`
	Latitude  float64 `json:"latitude"`
	Longitude float64 `json:"longitude"`
}

// SearchPlaces finds municipalities and cities by name (Open-Meteo geocoding).
func SearchPlaces(ctx context.Context, query, language string) ([]Place, error) {
	var result struct {
		Results []struct {
			Name      string  `json:"name"`
			Admin1    string  `json:"admin1"`
			Country   string  `json:"country"`
			Latitude  float64 `json:"latitude"`
			Longitude float64 `json:"longitude"`
		} `json:"results"`
	}
	u := "https://geocoding-api.open-meteo.com/v1/search?count=8&format=json&name=" + url.QueryEscape(query) + "&language=" + url.QueryEscape(language)
	if err := getJSON(ctx, u, nil, &result); err != nil {
		return nil, err
	}
	places := []Place{}
	for _, r := range result.Results {
		places = append(places, Place{Name: r.Name, Region: r.Admin1, Country: r.Country, Latitude: r.Latitude, Longitude: r.Longitude})
	}
	return places, nil
}

// Weather is the current weather and a short forecast.
type Weather struct {
	Place       string     `json:"place"`
	Temperature float64    `json:"temperature"`
	Code        int        `json:"code"`
	IsDay       bool       `json:"isDay"`
	Wind        float64    `json:"wind"`
	Days        []Forecast `json:"days"`
	Updated     time.Time  `json:"updated"`
}

// Forecast is the weather of one day. Code is a WMO weather code.
type Forecast struct {
	Date string  `json:"date"`
	Max  float64 `json:"max"`
	Min  float64 `json:"min"`
	Code int     `json:"code"`
}

var weatherCache = newCache[Weather]()

// CurrentWeather returns the weather for a location (cached for 15 minutes).
func CurrentWeather(ctx context.Context, place string, lat, lon float64) (Weather, error) {
	key := fmt.Sprintf("%.4f,%.4f", lat, lon)
	return weatherCache.get(key, 15*time.Minute, func() (Weather, error) {
		var r struct {
			Current struct {
				Temperature float64 `json:"temperature_2m"`
				Code        int     `json:"weather_code"`
				IsDay       int     `json:"is_day"`
				Wind        float64 `json:"wind_speed_10m"`
			} `json:"current"`
			Daily struct {
				Time []string  `json:"time"`
				Max  []float64 `json:"temperature_2m_max"`
				Min  []float64 `json:"temperature_2m_min"`
				Code []int     `json:"weather_code"`
			} `json:"daily"`
		}
		u := fmt.Sprintf("https://api.open-meteo.com/v1/forecast?latitude=%.4f&longitude=%.4f&current=temperature_2m,weather_code,is_day,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,weather_code&timezone=auto&forecast_days=3", lat, lon)
		if err := getJSON(ctx, u, nil, &r); err != nil {
			return Weather{}, err
		}
		w := Weather{Place: place, Temperature: r.Current.Temperature, Code: r.Current.Code, IsDay: r.Current.IsDay == 1, Wind: r.Current.Wind, Updated: time.Now()}
		for i := range r.Daily.Time {
			if i < len(r.Daily.Max) && i < len(r.Daily.Min) && i < len(r.Daily.Code) {
				w.Days = append(w.Days, Forecast{Date: r.Daily.Time[i], Max: r.Daily.Max[i], Min: r.Daily.Min[i], Code: r.Daily.Code[i]})
			}
		}
		return w, nil
	})
}
