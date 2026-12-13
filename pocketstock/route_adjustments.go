package pocketstock

import (
	"net/http"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

func handleAdjustment(e *core.RequestEvent) error {
	actor, err := actorFromRequest(e)
	if err != nil {
		return err
	}
	if !actor.IsAdmin() {
		return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
	}
	var body struct {
		Hub     string `json:"hub"`
		Variant string `json:"variant"`
		Change  int    `json:"change"`
		Reason  string `json:"reason"`
	}
	if err := parseBody(e, &body); err != nil {
		return err
	}
	body.Reason = strings.TrimSpace(body.Reason)
	if body.Hub == "" || body.Variant == "" || body.Change == 0 || body.Reason == "" {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, nil)
	}

	var header *core.Record
	err = e.App.RunInTransaction(func(tx core.App) error {
		if _, err := findActiveHub(tx, body.Hub); err != nil {
			return err
		}
		if _, err := loadActiveVariants(tx, []string{body.Variant}); err != nil {
			return err
		}
		col, err := tx.FindCollectionByNameOrId(ColAdjustments)
		if err != nil {
			return err
		}
		header = core.NewRecord(col)
		header.Set("hub", body.Hub)
		header.Set("variant", body.Variant)
		header.Set("change", body.Change)
		header.Set("reason", body.Reason)
		setWho(header, actor)
		if err := tx.Save(header); err != nil {
			return err
		}
		mv := Movement{Kind: KindAdjustment, RefField: "ref_adjustment", RefId: header.Id, Actor: actor}
		return changeStock(tx, body.Hub, body.Variant, body.Change, mv)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, header)
}
