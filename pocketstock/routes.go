package pocketstock

import (
	"database/sql"
	"errors"
	"net/http"

	"github.com/pocketbase/pocketbase/apis"
	"github.com/pocketbase/pocketbase/core"
)

// bindRoutes registers the /api/stock endpoints.
func bindRoutes(app core.App) {
	app.OnServe().BindFunc(func(se *core.ServeEvent) error {
		g := se.Router.Group("/api/stock").Bind(apis.RequireAuth())
		g.POST("/in", handleStockIn)
		g.POST("/transfers", handleTransfer)
		g.POST("/adjustments", handleAdjustment)
		g.POST("/sales", handleSale)
		g.POST("/sales/{id}/cancel", handleSaleCancel)
		g.GET("/reports/sales", handleSalesReport)
		return se.Next()
	})
}

// parseBody binds the JSON body, mapping any failure to 400 invalid_input.
func parseBody(e *core.RequestEvent, dst any) error {
	if err := e.BindBody(dst); err != nil {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, nil)
	}
	return nil
}

// findActiveHub returns the hub or an inactive_hub error when missing or inactive.
func findActiveHub(tx core.App, id string) (*core.Record, error) {
	if id == "" {
		return nil, stockErr(http.StatusBadRequest, ErrInactiveHub, map[string]any{"hub": id})
	}
	h, err := tx.FindRecordById(ColHubs, id)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return nil, stockErr(http.StatusBadRequest, ErrInactiveHub, map[string]any{"hub": id})
		}
		return nil, err
	}
	if !h.GetBool("active") {
		return nil, stockErr(http.StatusBadRequest, ErrInactiveHub, map[string]any{"hub": id})
	}
	return h, nil
}

// setWho stamps the actor on a header record.
func setWho(r *core.Record, a *Actor) {
	r.Set("by_staff", a.StaffId())
	r.Set("by_superuser", a.IsSuperuser)
}

func variantIds(lines []Line) []string {
	ids := make([]string, len(lines))
	for i, l := range lines {
		ids[i] = l.Variant
	}
	return ids
}

// saveItems writes one item record per line.
func saveItems(tx core.App, col, parentField, parentId string, lines []Line) error {
	c, err := tx.FindCollectionByNameOrId(col)
	if err != nil {
		return err
	}
	for _, l := range lines {
		it := core.NewRecord(c)
		it.Set(parentField, parentId)
		it.Set("variant", l.Variant)
		it.Set("quantity", l.Quantity)
		if err := tx.Save(it); err != nil {
			return err
		}
	}
	return nil
}
