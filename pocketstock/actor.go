package pocketstock

import (
	"net/http"

	"github.com/pocketbase/pocketbase/core"
)

// Actor is the authenticated caller of a PocketStock request.
type Actor struct {
	Record      *core.Record
	IsSuperuser bool
}

// Has reports whether the actor holds the role (superusers hold every role).
func (a *Actor) Has(role string) bool {
	if a.IsSuperuser {
		return true
	}
	for _, r := range a.Record.GetStringSlice("roles") {
		if r == role {
			return true
		}
	}
	return false
}

// IsAdmin reports whether the actor is an admin or a superuser.
func (a *Actor) IsAdmin() bool { return a.Has(RoleAdmin) }

// HubId returns the actor's hub id ("" for superusers and hubless admins).
func (a *Actor) HubId() string {
	if a.IsSuperuser {
		return ""
	}
	return a.Record.GetString("hub")
}

// StaffId returns the staff record id ("" for superusers).
func (a *Actor) StaffId() string {
	if a.IsSuperuser {
		return ""
	}
	return a.Record.Id
}

// SuperuserId returns the superuser record id ("" for staff).
func (a *Actor) SuperuserId() string {
	if a.IsSuperuser {
		return a.Record.Id
	}
	return ""
}

// actorFromRequest resolves the request auth into an Actor.
func actorFromRequest(e *core.RequestEvent) (*Actor, error) {
	if e.Auth == nil {
		return nil, stockErr(http.StatusUnauthorized, ErrUnauthorized, nil)
	}
	switch e.Auth.Collection().Name {
	case core.CollectionNameSuperusers:
		return &Actor{Record: e.Auth, IsSuperuser: true}, nil
	case ColStaff:
		fresh, err := e.App.FindRecordById(ColStaff, e.Auth.Id)
		if err != nil || !fresh.GetBool("active") {
			return nil, stockErr(http.StatusForbidden, ErrInactiveStaff, nil)
		}
		return &Actor{Record: fresh}, nil
	}
	return nil, stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
}
