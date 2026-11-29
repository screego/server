package admin

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"github.com/gorilla/mux"
	"github.com/stretchr/testify/require"
)

func TestUsers(t *testing.T) {
	dir := t.TempDir()
	store, err := Open(dir)
	require.NoError(t, err)
	gent, _ := store.AddLocation(LocationUpdate{Name: "Gent"})

	_, err = store.AddUser(UserUpdate{Username: "jan", Password: "short", Role: RoleAll})
	require.ErrorIs(t, err, ErrInvalidUser)
	_, err = store.AddUser(UserUpdate{Username: "jan", Password: "lang-genoeg-wachtwoord", Role: RoleLocation})
	require.ErrorIs(t, err, ErrInvalidUser, "a location administrator needs a location")
	jan, err := store.AddUser(UserUpdate{Username: " Jan ", Name: "Jan", Password: "lang-genoeg-wachtwoord", Role: RoleLocation, Locations: []string{gent.ID, gent.ID}})
	require.NoError(t, err)
	require.Equal(t, "jan", jan.Username)
	require.Equal(t, []string{gent.ID}, jan.Locations)
	require.Empty(t, jan.Hash, "the hash is never returned")
	_, err = store.AddUser(UserUpdate{Username: "jan", Password: "lang-genoeg-wachtwoord", Role: RoleAll})
	require.ErrorIs(t, err, ErrUserExists)

	_, ok := store.Authenticate("JAN", "lang-genoeg-wachtwoord")
	require.True(t, ok)
	_, ok = store.Authenticate("jan", "fout-wachtwoord")
	require.False(t, ok)

	// Persisted with a salted hash; an empty password keeps it.
	reopened, err := Open(dir)
	require.NoError(t, err)
	_, err = reopened.UpdateUser(jan.ID, UserUpdate{Username: "jan", Name: "Jan Peeters", Role: RoleLocation, Locations: []string{gent.ID}})
	require.NoError(t, err)
	_, ok = reopened.Authenticate("jan", "lang-genoeg-wachtwoord")
	require.True(t, ok)
	require.NoError(t, reopened.DeleteUser(jan.ID))
	_, ok = reopened.Authenticate("jan", "lang-genoeg-wachtwoord")
	require.False(t, ok)
}

func TestLocationAdministratorScope(t *testing.T) {
	store, err := Open(t.TempDir())
	require.NoError(t, err)
	gent, _ := store.AddLocation(LocationUpdate{Name: "Gent"})
	ams, _ := store.AddLocation(LocationUpdate{Name: "Amsterdam"})
	leie, _ := store.AddRoom("De Leie", gent.ID)
	board, _ := store.AddRoom("Boardroom", ams.ID)
	_, err = store.AddUser(UserUpdate{Username: "gent", Password: "lang-genoeg-wachtwoord", Role: RoleLocation, Locations: []string{gent.ID}})
	require.NoError(t, err)

	adm := New(store, "admin", "admin-password", false)
	r := mux.NewRouter()
	adm.Register(r, func() (map[string]interface{}, error) {
		return map[string]interface{}{leie.ID: 1, board.ID: 1}, nil
	})
	login := httptest.NewRecorder()
	loginReq := httptest.NewRequest("POST", "/admin/api/login", strings.NewReader(`{"user":"gent","password":"lang-genoeg-wachtwoord"}`))
	loginReq.Header.Set("Content-Type", "application/json")
	r.ServeHTTP(login, loginReq)
	require.Equal(t, http.StatusOK, login.Code)
	cookie := login.Result().Cookies()[0]
	do := func(method, path, body string) *httptest.ResponseRecorder {
		req := httptest.NewRequest(method, path, strings.NewReader(body))
		req.AddCookie(cookie)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		return rec
	}

	var rooms []MeetingRoom
	require.NoError(t, json.Unmarshal(do("GET", "/admin/api/rooms", "").Body.Bytes(), &rooms))
	require.Len(t, rooms, 1)
	require.Equal(t, leie.ID, rooms[0].ID)
	var status map[string]interface{}
	require.NoError(t, json.Unmarshal(do("GET", "/admin/api/status", "").Body.Bytes(), &status))
	require.Len(t, status, 1, "live status only for own rooms")

	require.Equal(t, http.StatusForbidden, do("POST", "/admin/api/rooms/"+board.ID+"/code", "").Code)
	require.Equal(t, http.StatusForbidden, do("DELETE", "/admin/api/rooms/"+board.ID, "").Code)
	require.Equal(t, http.StatusForbidden, do("POST", "/admin/api/rooms", `{"name":"x","location":"`+ams.ID+`"}`).Code)
	require.Equal(t, http.StatusForbidden, do("PUT", "/admin/api/rooms/"+leie.ID, `{"name":"De Leie","layout":"welcome","location":"`+ams.ID+`"}`).Code, "can't move a room to another location")
	require.Equal(t, http.StatusOK, do("POST", "/admin/api/rooms/"+leie.ID+"/code", "").Code)
	require.Equal(t, http.StatusCreated, do("POST", "/admin/api/rooms", `{"name":"Atelier","location":"`+gent.ID+`"}`).Code)
	require.Equal(t, http.StatusForbidden, do("PUT", "/admin/api/locations/"+ams.ID, `{"name":"x"}`).Code)
	require.Equal(t, http.StatusOK, do("PUT", "/admin/api/locations/"+gent.ID, `{"name":"Gent centrum"}`).Code)
	require.Equal(t, http.StatusForbidden, do("POST", "/admin/api/locations", `{"name":"x"}`).Code)
	require.Equal(t, http.StatusForbidden, do("PUT", "/admin/api/branding", `{}`).Code)
	require.Equal(t, http.StatusForbidden, do("GET", "/admin/api/users", "").Code)

	var session struct {
		User Principal `json:"user"`
	}
	require.NoError(t, json.Unmarshal(do("GET", "/admin/api/session", "").Body.Bytes(), &session))
	require.Equal(t, RoleLocation, session.User.Role)
	require.False(t, session.User.All())
}
