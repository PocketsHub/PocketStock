package pocketstock

import (
	"net/http"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

const adminFilter = "active = true && roles:each ?= 'admin' && id != {:id}"

func hasRole(r *core.Record, role string) bool {
	for _, v := range r.GetStringSlice("roles") {
		if v == role {
			return true
		}
	}
	return false
}

func isActiveAdmin(r *core.Record) bool {
	return r.GetBool("active") && hasRole(r, RoleAdmin)
}

// staffHistoryRefs lists every history relation that points at a staff record.
var staffHistoryRefs = []struct{ col, field string }{
	{ColMovements, "by_staff"},
	{ColStockIns, "by_staff"},
	{ColTransfers, "by_staff"},
	{ColAdjustments, "by_staff"},
	{ColSales, "seller"},
	{ColSales, "cancelled_by"},
}

func bindGuards(app core.App) {
	hubSave := func(e *core.RecordEvent) error {
		r := e.Record
		if r.GetString("type") == "main" {
			n, err := e.App.CountRecords(ColHubs, dbx.NewExp("type = 'main' AND id != {:id}", dbx.Params{"id": r.Id}))
			if err != nil {
				return err
			}
			if n > 0 {
				return stockErr(http.StatusBadRequest, ErrMainHubExists, nil)
			}
		}
		if !r.IsNew() {
			orig := r.Original()
			if orig.GetString("type") == "main" && (r.GetString("type") != "main" || !r.GetBool("active")) {
				return stockErr(http.StatusBadRequest, ErrMainHubLocked, nil)
			}
		}
		return e.Next()
	}
	app.OnRecordCreate(ColHubs).BindFunc(hubSave)
	app.OnRecordUpdate(ColHubs).BindFunc(hubSave)

	// runs before e.Next() so the client sees hub_in_use, not a generic reference error
	app.OnRecordDelete(ColHubs).BindFunc(func(e *core.RecordEvent) error {
		if e.Record.GetString("type") == "main" {
			return stockErr(http.StatusBadRequest, ErrMainHubLocked, nil)
		}
		p := dbx.Params{"h": e.Record.Id}
		for _, col := range []string{ColMovements, ColStaff} {
			n, err := e.App.CountRecords(col, dbx.NewExp("hub = {:h}", p))
			if err != nil {
				return err
			}
			if n > 0 {
				return stockErr(http.StatusBadRequest, ErrHubInUse, nil)
			}
		}
		return e.Next()
	})

	otherAdmins := func(app core.App, id string) (int, error) {
		rs, err := app.FindRecordsByFilter(ColStaff, adminFilter, "", 1, 0, dbx.Params{"id": id})
		return len(rs), err
	}

	staffSave := func(e *core.RecordEvent) error {
		r := e.Record
		if len(r.GetStringSlice("roles")) == 0 {
			return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "roles"})
		}
		if !hasRole(r, RoleAdmin) && r.GetString("hub") == "" {
			return stockErr(http.StatusBadRequest, ErrHubRequired, nil)
		}
		if !r.IsNew() && isActiveAdmin(r.Original()) && !isActiveAdmin(r) {
			n, err := otherAdmins(e.App, r.Id)
			if err != nil {
				return err
			}
			if n == 0 {
				return stockErr(http.StatusBadRequest, ErrLastAdmin, nil)
			}
		}
		return e.Next()
	}
	app.OnRecordCreate(ColStaff).BindFunc(staffSave)
	app.OnRecordUpdate(ColStaff).BindFunc(staffSave)

	// history keeps who did what: PocketBase would blank these optional relations on delete,
	// so a staff member referenced by any history record must be deactivated instead.
	app.OnRecordDelete(ColStaff).BindFunc(func(e *core.RecordEvent) error {
		p := dbx.Params{"s": e.Record.Id}
		for _, ref := range staffHistoryRefs {
			n, err := e.App.CountRecords(ref.col, dbx.NewExp(ref.field+" = {:s}", p))
			if err != nil {
				return err
			}
			if n > 0 {
				return stockErr(http.StatusBadRequest, ErrStaffInUse, nil)
			}
		}
		if isActiveAdmin(e.Record) {
			n, err := otherAdmins(e.App, e.Record.Id)
			if err != nil {
				return err
			}
			if n == 0 {
				return stockErr(http.StatusBadRequest, ErrLastAdmin, nil)
			}
		}
		return e.Next()
	})
}
