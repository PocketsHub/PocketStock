package pocketstock

import (
	"net/http"

	"github.com/pocketbase/pocketbase/core"
)

func handleStockIn(e *core.RequestEvent) error {
	actor, err := actorFromRequest(e)
	if err != nil {
		return err
	}
	if !actor.IsAdmin() && !actor.Has(RoleStockKeeper) {
		return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
	}
	var body struct {
		Lines []Line `json:"lines"`
		Note  string `json:"note"`
	}
	if err := parseBody(e, &body); err != nil {
		return err
	}

	var header *core.Record
	err = e.App.RunInTransaction(func(tx core.App) error {
		main, err := tx.FindFirstRecordByFilter(ColHubs, "type = 'main'")
		if err != nil {
			return err
		}
		if !actor.IsAdmin() && actor.HubId() != main.Id {
			return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
		}
		lines, err := mergeLines(body.Lines)
		if err != nil {
			return err
		}
		if _, err := loadActiveVariants(tx, variantIds(lines)); err != nil {
			return err
		}
		col, err := tx.FindCollectionByNameOrId(ColStockIns)
		if err != nil {
			return err
		}
		header = core.NewRecord(col)
		header.Set("hub", main.Id)
		header.Set("note", body.Note)
		setWho(header, actor)
		if err := tx.Save(header); err != nil {
			return err
		}
		if err := saveItems(tx, ColStockInItems, "stock_in", header.Id, lines); err != nil {
			return err
		}
		for _, l := range lines {
			mv := Movement{Kind: KindStockIn, RefField: "ref_stock_in", RefId: header.Id, Actor: actor}
			if err := changeStock(tx, main.Id, l.Variant, l.Quantity, mv); err != nil {
				return err
			}
		}
		return nil
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, header)
}
