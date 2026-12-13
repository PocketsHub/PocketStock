package pocketstock

import (
	"net/http"

	"github.com/pocketbase/pocketbase/core"
)

func handleTransfer(e *core.RequestEvent) error {
	actor, err := actorFromRequest(e)
	if err != nil {
		return err
	}
	if !actor.IsAdmin() && !actor.Has(RoleStockKeeper) {
		return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
	}
	var body struct {
		FromHub string `json:"from_hub"`
		ToHub   string `json:"to_hub"`
		Lines   []Line `json:"lines"`
		Note    string `json:"note"`
	}
	if err := parseBody(e, &body); err != nil {
		return err
	}
	if !actor.IsAdmin() && (body.FromHub == "" || body.FromHub != actor.HubId()) {
		return stockErr(http.StatusForbidden, ErrWrongHub, nil)
	}
	if body.FromHub != "" && body.FromHub == body.ToHub {
		return stockErr(http.StatusBadRequest, ErrSameHub, nil)
	}

	var header *core.Record
	err = e.App.RunInTransaction(func(tx core.App) error {
		if _, err := findActiveHub(tx, body.FromHub); err != nil {
			return err
		}
		if _, err := findActiveHub(tx, body.ToHub); err != nil {
			return err
		}
		lines, err := mergeLines(body.Lines)
		if err != nil {
			return err
		}
		if _, err := loadActiveVariants(tx, variantIds(lines)); err != nil {
			return err
		}
		col, err := tx.FindCollectionByNameOrId(ColTransfers)
		if err != nil {
			return err
		}
		header = core.NewRecord(col)
		header.Set("from_hub", body.FromHub)
		header.Set("to_hub", body.ToHub)
		header.Set("note", body.Note)
		setWho(header, actor)
		if err := tx.Save(header); err != nil {
			return err
		}
		if err := saveItems(tx, ColTransferItems, "transfer", header.Id, lines); err != nil {
			return err
		}
		for _, l := range lines {
			out := Movement{Kind: KindTransferOut, RefField: "ref_transfer", RefId: header.Id, Actor: actor}
			if err := changeStock(tx, body.FromHub, l.Variant, -l.Quantity, out); err != nil {
				return err
			}
			in := Movement{Kind: KindTransferIn, RefField: "ref_transfer", RefId: header.Id, Actor: actor}
			if err := changeStock(tx, body.ToHub, l.Variant, l.Quantity, in); err != nil {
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
