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

// maxUnitPrice keeps a typed price (minor units) far away from integer overflow.
const maxUnitPrice = 10_000_000_000

// SaleLine is a sold line. Price is the unit price agreed with the client; without it the item
// is sold at its normal price.
type SaleLine struct {
	Line
	Price *int `json:"price"`
}

// saleLines validates and merges the lines and returns the changed prices by variant.
func saleLines(in []SaleLine) ([]Line, map[string]int, error) {
	plain := make([]Line, len(in))
	changed := map[string]int{}
	priced := map[string]bool{}
	for i, l := range in {
		plain[i] = l.Line
		// the same item twice must agree on its price
		if had, seen := priced[l.Variant]; seen && (had != (l.Price != nil) || (had && changed[l.Variant] != *l.Price)) {
			return nil, nil, stockErr(http.StatusBadRequest, ErrInvalidLines, nil)
		}
		priced[l.Variant] = l.Price != nil
		if l.Price == nil {
			continue
		}
		if *l.Price < 0 || *l.Price > maxUnitPrice {
			return nil, nil, stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "price"})
		}
		changed[l.Variant] = *l.Price
	}
	lines, err := mergeLines(plain)
	return lines, changed, err
}

// checkPriceFloor makes lowered prices count towards the maximum discount: together with the
// discount they may not take more than maxPercent off the normal prices.
func checkPriceFloor(lines []Line, listPrices map[string]int, total int, maxPercent int) error {
	normal := 0
	for _, l := range lines {
		normal += listPrices[l.Variant] * l.Quantity
	}
	if normal-total > (normal*maxPercent+50)/100 {
		return stockErr(http.StatusBadRequest, ErrPriceTooLow, map[string]any{"max_percent": maxPercent})
	}
	return nil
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
		Hub           string     `json:"hub"`
		ClientName    string     `json:"client_name"`
		ClientPhone   string     `json:"client_phone"`
		Lines         []SaleLine `json:"lines"`
		DiscountType  string     `json:"discount_type"`
		DiscountValue int        `json:"discount_value"`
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
	// the client's name, phone and the receipt photo are optional; a phone, when given, must be valid
	files, _ := e.FindUploadedFiles("receipt")
	body.ClientName = strings.TrimSpace(body.ClientName)
	body.ClientPhone = strings.TrimSpace(body.ClientPhone)
	if body.ClientPhone != "" && !phoneRe.MatchString(body.ClientPhone) {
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
		lines, changed, err := saleLines(body.Lines)
		if err != nil {
			return err
		}
		variants, err := loadActiveVariants(tx, variantIds(lines))
		if err != nil {
			return err
		}
		listPrices := make(map[string]int, len(variants))
		prices := make(map[string]int, len(variants))
		for id, v := range variants {
			listPrices[id] = v.GetInt("price")
			prices[id] = listPrices[id]
			if p, ok := changed[id]; ok {
				prices[id] = p
			}
		}
		settings, err := tx.FindFirstRecordByFilter(ColSettings, "")
		if err != nil {
			return err
		}
		maxPercent := settings.GetInt("max_discount_percent")
		subtotal, discount, total, err := computeTotals(lines, prices, body.DiscountType, body.DiscountValue, maxPercent)
		if err != nil {
			return err
		}
		// administrators can change the products' own prices, so they are free here too
		if len(changed) > 0 && !actor.IsAdmin() {
			if err := checkPriceFloor(lines, listPrices, total, maxPercent); err != nil {
				return err
			}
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
		if len(files) > 0 {
			header.Set("receipt", files[0])
		}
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
			it.Set("list_price", listPrices[l.Variant])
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
