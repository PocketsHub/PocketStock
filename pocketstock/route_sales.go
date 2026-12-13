package pocketstock

import (
	"database/sql"
	"errors"
	"net/http"
	"regexp"
	"strings"

	validation "github.com/pocketbase/ozzo-validation/v4"
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

var phoneRe = regexp.MustCompile(`^\+?[0-9 ]{6,20}$`)

// computeTotals prices the lines and applies the discount. Money is in integer minor units.
func computeTotals(lines []Line, prices map[string]int, discountType string, discountValue int, maxPercent int) (subtotal, discountAmount, total int, err error) {
	for _, l := range lines {
		subtotal += prices[l.Variant] * l.Quantity
	}
	if discountValue < 0 {
		return 0, 0, 0, stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "discount_value"})
	}
	tooHigh := stockErr(http.StatusBadRequest, ErrDiscountTooHigh, map[string]any{"max_percent": maxPercent})
	switch discountType {
	case "none":
		if discountValue != 0 {
			return 0, 0, 0, stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "discount_value"})
		}
	case "percent":
		if discountValue > 100 || discountValue > maxPercent {
			return 0, 0, 0, tooHigh
		}
		discountAmount = (subtotal*discountValue + 50) / 100
	case "amount":
		if discountValue > subtotal || discountValue*100 > subtotal*maxPercent {
			return 0, 0, 0, tooHigh
		}
		discountAmount = discountValue
	default:
		return 0, 0, 0, stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "discount_type"})
	}
	return subtotal, discountAmount, subtotal - discountAmount, nil
}

func handleSale(e *core.RequestEvent) error {
	actor, err := actorFromRequest(e)
	if err != nil {
		return err
	}
	if !actor.IsAdmin() && !actor.Has(RoleSeller) {
		return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
	}
	var body struct {
		Hub           string `json:"hub"`
		ClientName    string `json:"client_name"`
		ClientPhone   string `json:"client_phone"`
		Lines         []Line `json:"lines"`
		DiscountType  string `json:"discount_type"`
		DiscountValue int    `json:"discount_value"`
	}
	if err := parseBody(e, &body); err != nil {
		return err
	}
	hubId := body.Hub
	if actor.IsAdmin() {
		if hubId == "" {
			return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "hub"})
		}
	} else {
		if hubId != "" && hubId != actor.HubId() {
			return stockErr(http.StatusForbidden, ErrWrongHub, nil)
		}
		hubId = actor.HubId()
	}
	files, _ := e.FindUploadedFiles("receipt")
	if len(files) == 0 {
		return stockErr(http.StatusBadRequest, ErrReceiptRequired, nil)
	}
	body.ClientName = strings.TrimSpace(body.ClientName)
	body.ClientPhone = strings.TrimSpace(body.ClientPhone)
	if body.ClientName == "" {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "client_name"})
	}
	if !phoneRe.MatchString(body.ClientPhone) {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "client_phone"})
	}
	if body.DiscountType == "" {
		body.DiscountType = "none"
	}

	var header *core.Record
	err = e.App.RunInTransaction(func(tx core.App) error {
		if _, err := findActiveHub(tx, hubId); err != nil {
			return err
		}
		lines, err := mergeLines(body.Lines)
		if err != nil {
			return err
		}
		variants, err := loadActiveVariants(tx, variantIds(lines))
		if err != nil {
			return err
		}
		prices := make(map[string]int, len(variants))
		for id, v := range variants {
			prices[id] = v.GetInt("price")
		}
		settings, err := tx.FindFirstRecordByFilter(ColSettings, "")
		if err != nil {
			return err
		}
		subtotal, discount, total, err := computeTotals(lines, prices, body.DiscountType, body.DiscountValue, settings.GetInt("max_discount_percent"))
		if err != nil {
			return err
		}

		col, err := tx.FindCollectionByNameOrId(ColSales)
		if err != nil {
			return err
		}
		header = core.NewRecord(col)
		header.Set("hub", hubId)
		header.Set("seller", actor.StaffId())
		header.Set("by_superuser", actor.IsSuperuser)
		header.Set("client_name", body.ClientName)
		header.Set("client_phone", body.ClientPhone)
		header.Set("receipt", files[0])
		header.Set("subtotal", subtotal)
		header.Set("discount_type", body.DiscountType)
		header.Set("discount_value", body.DiscountValue)
		header.Set("discount_amount", discount)
		header.Set("total", total)
		header.Set("status", "completed")
		if err := tx.Save(header); err != nil {
			var ve validation.Errors
			if errors.As(err, &ve) {
				if _, ok := ve["receipt"]; ok {
					return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "receipt"})
				}
			}
			return err
		}

		itemCol, err := tx.FindCollectionByNameOrId(ColSaleItems)
		if err != nil {
			return err
		}
		for _, l := range lines {
			it := core.NewRecord(itemCol)
			it.Set("sale", header.Id)
			it.Set("variant", l.Variant)
			it.Set("quantity", l.Quantity)
			it.Set("unit_price", prices[l.Variant])
			it.Set("line_total", prices[l.Variant]*l.Quantity)
			if err := tx.Save(it); err != nil {
				return err
			}
			mv := Movement{Kind: KindSale, RefField: "ref_sale", RefId: header.Id, Actor: actor}
			if err := changeStock(tx, hubId, l.Variant, -l.Quantity, mv); err != nil {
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

func handleSaleCancel(e *core.RequestEvent) error {
	actor, err := actorFromRequest(e)
	if err != nil {
		return err
	}
	if !actor.IsAdmin() {
		return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
	}
	var body struct {
		Reason string `json:"reason"`
	}
	if err := parseBody(e, &body); err != nil {
		return err
	}
	body.Reason = strings.TrimSpace(body.Reason)
	if body.Reason == "" {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "reason"})
	}
	id := e.Request.PathValue("id")

	var sale *core.Record
	err = e.App.RunInTransaction(func(tx core.App) error {
		var err error
		sale, err = tx.FindRecordById(ColSales, id)
		if err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return stockErr(http.StatusNotFound, ErrNotFound, nil)
			}
			return err
		}
		if sale.GetString("status") == "cancelled" {
			return stockErr(http.StatusBadRequest, ErrSaleAlreadyCancelled, nil)
		}
		items, err := tx.FindRecordsByFilter(ColSaleItems, "sale = {:s}", "", 0, 0, map[string]any{"s": sale.Id})
		if err != nil {
			return err
		}
		for _, it := range items {
			mv := Movement{Kind: KindSaleCancel, RefField: "ref_sale", RefId: sale.Id, Actor: actor}
			if err := changeStock(tx, sale.GetString("hub"), it.GetString("variant"), it.GetInt("quantity"), mv); err != nil {
				return err
			}
		}
		sale.Set("status", "cancelled")
		sale.Set("cancel_reason", body.Reason)
		sale.Set("cancelled_by", actor.StaffId())
		sale.Set("cancelled_at", types.NowDateTime())
		return tx.Save(sale)
	})
	if err != nil {
		return err
	}
	return e.JSON(http.StatusOK, sale)
}
