package pocketstock

import (
	"database/sql"
	"errors"
	"fmt"

	"github.com/pocketbase/pocketbase/core"
)

// Line is one variant/quantity pair of a stock operation.
type Line struct {
	Variant  string `json:"variant"`
	Quantity int    `json:"quantity"`
}

// Movement describes the ledger entry written by changeStock.
// RefField is one of ref_sale|ref_transfer|ref_stock_in|ref_adjustment.
type Movement struct {
	Kind, RefField, RefId string
	Actor                 *Actor
}

var validRefFields = map[string]bool{"ref_sale": true, "ref_transfer": true, "ref_stock_in": true, "ref_adjustment": true}

// mergeLines validates lines and sums duplicates, keeping first-appearance order.
func mergeLines(lines []Line) ([]Line, error) {
	if len(lines) == 0 {
		return nil, stockErr(400, ErrInvalidLines, nil)
	}
	idx := make(map[string]int, len(lines))
	out := make([]Line, 0, len(lines))
	for _, l := range lines {
		if l.Variant == "" || l.Quantity <= 0 {
			return nil, stockErr(400, ErrInvalidLines, nil)
		}
		if i, ok := idx[l.Variant]; ok {
			out[i].Quantity += l.Quantity
			continue
		}
		idx[l.Variant] = len(out)
		out = append(out, l)
	}
	return out, nil
}

// loadActiveVariants returns the variants by id, failing on the first missing or inactive one
// (a variant whose product is inactive counts as inactive).
func loadActiveVariants(tx core.App, ids []string) (map[string]*core.Record, error) {
	res := make(map[string]*core.Record, len(ids))
	for _, id := range ids {
		v, err := tx.FindRecordById(ColVariants, id)
		if err != nil || !v.GetBool("active") {
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return nil, err
			}
			return nil, stockErr(400, ErrInactiveVariant, map[string]any{"variant": id})
		}
		// a deactivated product blocks all of its variants
		p, err := tx.FindRecordById(ColProducts, v.GetString("product"))
		if err != nil || !p.GetBool("active") {
			if err != nil && !errors.Is(err, sql.ErrNoRows) {
				return nil, err
			}
			return nil, stockErr(400, ErrInactiveVariant, map[string]any{"variant": id})
		}
		res[id] = v
	}
	return res, nil
}

// changeStock applies delta to the hub's stock row and appends one ledger movement.
// Call it only inside a transaction.
func changeStock(tx core.App, hubId, variantId string, delta int, mv Movement) error {
	if delta == 0 {
		return stockErr(400, ErrInvalidLines, nil)
	}
	if (mv.RefField == "") != (mv.RefId == "") {
		return fmt.Errorf("changeStock: ref field %q and ref id %q must be set together", mv.RefField, mv.RefId)
	}
	if mv.RefField != "" && !validRefFields[mv.RefField] {
		return fmt.Errorf("changeStock: invalid ref field %q", mv.RefField)
	}
	row, err := tx.FindFirstRecordByFilter(ColStock, "hub = {:h} && variant = {:v}", map[string]any{"h": hubId, "v": variantId})
	if err != nil {
		if !errors.Is(err, sql.ErrNoRows) {
			return err
		}
		col, err := tx.FindCollectionByNameOrId(ColStock)
		if err != nil {
			return err
		}
		row = core.NewRecord(col)
		row.Set("hub", hubId)
		row.Set("variant", variantId)
		row.Set("quantity", 0)
	}
	current := row.GetInt("quantity")
	if current+delta < 0 {
		code := variantId
		if v, err := tx.FindRecordById(ColVariants, variantId); err == nil {
			code = v.GetString("code")
		}
		return stockErr(400, ErrInsufficientStock, map[string]any{"variant": code, "available": current, "requested": -delta})
	}
	row.Set("quantity", current+delta)
	if err := tx.Save(row); err != nil {
		return err
	}

	movCol, err := tx.FindCollectionByNameOrId(ColMovements)
	if err != nil {
		return err
	}
	m := core.NewRecord(movCol)
	m.Set("hub", hubId)
	m.Set("variant", variantId)
	m.Set("change", delta)
	m.Set("kind", mv.Kind)
	if mv.RefField != "" {
		m.Set(mv.RefField, mv.RefId)
	}
	if mv.Actor != nil {
		m.Set("by_staff", mv.Actor.StaffId())
		m.Set("by_superuser", mv.Actor.IsSuperuser)
	}
	return tx.Save(m)
}
