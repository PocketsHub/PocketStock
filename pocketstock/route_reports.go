package pocketstock

import (
	"net/http"
	"time"

	"github.com/pocketbase/dbx"
	"github.com/pocketbase/pocketbase/core"
)

const reportDateLayout = "2006-01-02"

type reportRow struct {
	Count     int `db:"count" json:"count"`
	Gross     int `db:"gross" json:"gross"`
	Discounts int `db:"discounts" json:"discounts"`
	Net       int `db:"net" json:"net"`
}

type reportHubRow struct {
	Hub     string `db:"hub" json:"hub"`
	HubName string `db:"hubName" json:"hubName"`
	reportRow
}

type reportDayRow struct {
	Day string `db:"day" json:"day"`
	reportRow
}

type reportSellerRow struct {
	Seller     string `db:"seller" json:"seller"`
	SellerName string `db:"sellerName" json:"sellerName"`
	reportRow
}

const reportAgg = "COUNT(*) AS count, " +
	"COALESCE(SUM(s.subtotal), 0) AS gross, " +
	"COALESCE(SUM(s.discount_amount), 0) AS discounts, " +
	"COALESCE(SUM(s.total), 0) AS net"

const reportWhere = "s.status = 'completed' AND s.created >= {:from} AND s.created < {:toNext} AND ({:hub} = '' OR s.hub = {:hub})"

func handleSalesReport(e *core.RequestEvent) error {
	actor, err := actorFromRequest(e)
	if err != nil {
		return err
	}
	if !actor.IsAdmin() {
		return stockErr(http.StatusForbidden, ErrForbiddenRole, nil)
	}
	today := time.Now().UTC().Format(reportDateLayout)
	fromS, toS := e.Request.URL.Query().Get("from"), e.Request.URL.Query().Get("to")
	if fromS == "" {
		fromS = today
	}
	if toS == "" {
		toS = today
	}
	from, err1 := time.Parse(reportDateLayout, fromS)
	to, err2 := time.Parse(reportDateLayout, toS)
	if err1 != nil {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "from"})
	}
	if err2 != nil {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "to"})
	}
	if from.After(to) {
		return stockErr(http.StatusBadRequest, ErrInvalidInput, map[string]any{"field": "from"})
	}
	params := dbx.Params{
		"from":   from.Format(reportDateLayout) + " 00:00:00.000Z",
		"toNext": to.AddDate(0, 0, 1).Format(reportDateLayout) + " 00:00:00.000Z",
		"hub":    e.Request.URL.Query().Get("hub"),
	}
	db := e.App.DB()

	var totals reportRow
	if err := db.NewQuery("SELECT " + reportAgg + " FROM sales s WHERE " + reportWhere).Bind(params).One(&totals); err != nil {
		return err
	}
	byHub := []reportHubRow{}
	if err := db.NewQuery("SELECT s.hub AS hub, COALESCE(h.name, '') AS hubName, " + reportAgg +
		" FROM sales s LEFT JOIN hubs h ON h.id = s.hub WHERE " + reportWhere +
		" GROUP BY s.hub ORDER BY hubName, s.hub").Bind(params).All(&byHub); err != nil {
		return err
	}
	byDay := []reportDayRow{}
	if err := db.NewQuery("SELECT substr(s.created, 1, 10) AS day, " + reportAgg +
		" FROM sales s WHERE " + reportWhere +
		" GROUP BY day ORDER BY day").Bind(params).All(&byDay); err != nil {
		return err
	}
	bySeller := []reportSellerRow{}
	if err := db.NewQuery("SELECT s.seller AS seller, COALESCE(st.name, '') AS sellerName, " + reportAgg +
		" FROM sales s LEFT JOIN staff st ON st.id = s.seller WHERE " + reportWhere +
		" GROUP BY s.seller ORDER BY sellerName, s.seller").Bind(params).All(&bySeller); err != nil {
		return err
	}
	return e.JSON(http.StatusOK, map[string]any{
		"totals": totals, "byHub": byHub, "byDay": byDay, "bySeller": bySeller,
	})
}
