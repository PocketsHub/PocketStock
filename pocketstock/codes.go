package pocketstock

import (
	"fmt"
	"net/http"
	"regexp"
	"strings"

	"github.com/pocketbase/pocketbase/core"
)

var prefixRe = regexp.MustCompile(`^[A-Z0-9]{0,10}$`)

// FormatProductCode returns prefix + n zero-padded to digits (no separator).
func FormatProductCode(prefix string, n, digits int) string {
	return fmt.Sprintf("%s%0*d", prefix, digits, n)
}

// FormatVariantCode returns productCode + n zero-padded to digits (no separator).
func FormatVariantCode(productCode string, n, digits int) string {
	return fmt.Sprintf("%s%0*d", productCode, digits, n)
}

func bindCodeHooks(app core.App) {
	app.OnRecordCreate(ColProducts).BindFunc(func(e *core.RecordEvent) error {
		return e.App.RunInTransaction(func(tx core.App) error {
			settings, err := tx.FindFirstRecordByFilter(ColSettings, "")
			if err != nil {
				return err
			}
			n := settings.GetInt("next_product_number")
			if n < 1 {
				n = 1
			}
			e.Record.Set("code", FormatProductCode(settings.GetString("code_prefix"), n, settings.GetInt("product_digits")))
			settings.Set("next_product_number", n+1)
			if err := tx.Save(settings); err != nil {
				return err
			}
			e.App = tx
			return e.Next()
		})
	})

	app.OnRecordCreate(ColVariants).BindFunc(func(e *core.RecordEvent) error {
		return e.App.RunInTransaction(func(tx core.App) error {
			product, err := tx.FindRecordById(ColProducts, e.Record.GetString("product"))
			if err != nil {
				return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "product"})
			}
			settings, err := tx.FindFirstRecordByFilter(ColSettings, "")
			if err != nil {
				return err
			}
			n := product.GetInt("next_variant_number")
			if n < 1 {
				n = 1
			}
			e.Record.Set("code", FormatVariantCode(product.GetString("code"), n, settings.GetInt("variant_digits")))
			product.Set("next_variant_number", n+1)
			if err := tx.Save(product); err != nil {
				return err
			}
			e.App = tx
			return e.Next()
		})
	})

	immutable := func(e *core.RecordEvent) error {
		if e.Record.GetString("code") != e.Record.Original().GetString("code") {
			return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "code"})
		}
		return e.Next()
	}
	app.OnRecordUpdate(ColProducts).BindFunc(immutable)
	app.OnRecordUpdate(ColVariants).BindFunc(immutable)

	app.OnRecordUpdate(ColSettings).BindFunc(func(e *core.RecordEvent) error {
		r, orig := e.Record, e.Record.Original()

		prefix := strings.ToUpper(strings.TrimSpace(r.GetString("code_prefix")))
		r.Set("code_prefix", prefix)
		if !prefixRe.MatchString(prefix) {
			return stockErr(http.StatusBadRequest, ErrInvalidPrefix, nil)
		}

		pd, vd := r.GetInt("product_digits"), r.GetInt("variant_digits")
		if pd < 1 || pd > 8 {
			return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "product_digits"})
		}
		if vd < 1 || vd > 4 {
			return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "variant_digits"})
		}
		if md := r.GetInt("max_discount_percent"); md < 0 || md > 100 {
			return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "max_discount_percent"})
		}

		if pd != orig.GetInt("product_digits") || vd != orig.GetInt("variant_digits") {
			total, err := e.App.CountRecords(ColProducts)
			if err != nil {
				return err
			}
			if total > 0 {
				return stockErr(http.StatusBadRequest, ErrDigitsLocked, nil)
			}
		}
		return e.Next()
	})
}
