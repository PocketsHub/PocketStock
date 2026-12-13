// Package psmigrations holds the PocketStock app migrations.
package psmigrations

import (
	"fmt"

	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

// Names and rule fragments are duplicated here (instead of imported) to avoid an import cycle
// with the parent package, which blank-imports this one.
const (
	colSettings      = "stock_settings"
	colHubs          = "hubs"
	colStaff         = "staff"
	colProducts      = "products"
	colVariants      = "variants"
	colStock         = "stock"
	colMovements     = "stock_movements"
	colStockIns      = "stock_ins"
	colStockInItems  = "stock_in_items"
	colTransfers     = "transfers"
	colTransferItems = "transfer_items"
	colSales         = "sales"
	colSaleItems     = "sale_items"
	colAdjustments   = "adjustments"

	ruleStaff = "@request.auth.collectionName = 'staff' && @request.auth.active = true"
	ruleAdmin = ruleStaff + " && @request.auth.roles:each ?= 'admin'"
)

// creation order (dependencies first); the down migration deletes in reverse.
var allCollections = []string{
	colSettings, colHubs, colStaff, colProducts, colVariants, colStock, colStockIns, colStockInItems,
	colTransfers, colTransferItems, colSales, colSaleItems, colAdjustments, colMovements,
}

func init() {
	core.AppMigrations.Register(up, down)
}

func up(app core.App) error {
	ids := map[string]string{}

	save := func(c *core.Collection, list, create, update, del *string) error {
		c.ListRule, c.ViewRule = list, list
		c.CreateRule, c.UpdateRule, c.DeleteRule = create, update, del
		if err := app.Save(c); err != nil {
			return err
		}
		ids[c.Name] = c.Id
		return nil
	}
	p := func(s string) *string { return types.Pointer(s) }
	rel := func(name, col string, required bool) *core.RelationField {
		return &core.RelationField{Name: name, CollectionId: ids[col], MaxSelect: 1, Required: required}
	}
	intField := func(name string, required bool) *core.NumberField {
		return &core.NumberField{Name: name, OnlyInt: true, Required: required}
	}
	created := func() *core.AutodateField { return &core.AutodateField{Name: "created", OnCreate: true} }

	adminOrHub := p(ruleAdmin + " || (" + ruleStaff + " && hub = @request.auth.hub)")

	// stock_settings
	settings := core.NewBaseCollection(colSettings)
	settings.Fields.Add(
		&core.TextField{Name: "code_prefix", Pattern: `^[A-Z0-9]{0,10}$`, Max: 10},
		&core.NumberField{Name: "product_digits", OnlyInt: true, Min: types.Pointer(1.0), Max: types.Pointer(10.0)},
		&core.NumberField{Name: "variant_digits", OnlyInt: true, Min: types.Pointer(1.0), Max: types.Pointer(10.0)},
		&core.NumberField{Name: "next_product_number", OnlyInt: true},
		&core.NumberField{Name: "max_discount_percent", OnlyInt: true, Min: types.Pointer(0.0), Max: types.Pointer(100.0)},
		&core.TextField{Name: "currency"},
	)
	if err := save(settings, p(ruleStaff), nil, p(ruleAdmin+" && @request.body.next_product_number:isset = false"), nil); err != nil {
		return err
	}

	// hubs
	hubs := core.NewBaseCollection(colHubs)
	hubs.Fields.Add(
		&core.TextField{Name: "name", Required: true},
		&core.SelectField{Name: "type", Values: []string{"main", "secondary"}, MaxSelect: 1, Required: true},
		&core.BoolField{Name: "active"},
	)
	hubs.AddIndex("idx_hubs_name", true, "name", "")
	if err := save(hubs, p(ruleStaff), p(ruleAdmin), p(ruleAdmin), p(ruleAdmin)); err != nil {
		return err
	}

	// staff
	staff := core.NewAuthCollection(colStaff)
	staff.PasswordAuth = core.PasswordAuthConfig{Enabled: true, IdentityFields: []string{"username", "email"}}
	staff.AuthRule = p("active = true")
	staff.Fields.Add(
		&core.EmailField{Name: "email", System: true},
		&core.TextField{Name: "name"},
		&core.TextField{Name: "username", Required: true},
		rel("hub", colHubs, false),
		&core.SelectField{Name: "roles", Values: []string{"admin", "stock_keeper", "seller"}, MaxSelect: 3, Required: true},
		&core.SelectField{Name: "language", Values: []string{"ar", "en"}, MaxSelect: 1},
		&core.BoolField{Name: "active"},
	)
	staff.AddIndex("idx_staff_username", true, "username", "")
	if err := save(staff,
		p(ruleAdmin+" || id = @request.auth.id"),
		p(ruleAdmin),
		p(ruleAdmin+" || (id = @request.auth.id && @request.body.roles:isset = false && @request.body.hub:isset = false && @request.body.active:isset = false)"),
		p(ruleAdmin)); err != nil {
		return err
	}

	// products
	catalogWrite := "(" + ruleAdmin + " || (" + ruleStaff + " && @request.auth.roles:each ?= 'stock_keeper')) && @request.body.code:isset = false"
	products := core.NewBaseCollection(colProducts)
	products.Fields.Add(
		&core.TextField{Name: "code"},
		&core.TextField{Name: "name", Required: true},
		&core.TextField{Name: "description"},
		&core.FileField{Name: "image", MaxSelect: 1, MaxSize: 5 << 20, MimeTypes: []string{"image/jpeg", "image/png", "image/webp", "image/heic"}},
		&core.BoolField{Name: "active"},
		&core.NumberField{Name: "next_variant_number", OnlyInt: true},
	)
	products.AddIndex("idx_products_code", true, "code", "code != ''")
	if err := save(products, p(ruleStaff), p(catalogWrite+" && @request.body.next_variant_number:isset = false"),
		p(catalogWrite+" && @request.body.next_variant_number:isset = false"), p(ruleAdmin)); err != nil {
		return err
	}

	// variants
	variants := core.NewBaseCollection(colVariants)
	variants.Fields.Add(
		rel("product", colProducts, true),
		&core.TextField{Name: "code"},
		&core.TextField{Name: "name"},
		&core.TextField{Name: "size"},
		&core.TextField{Name: "color"},
		&core.NumberField{Name: "price", OnlyInt: true, Min: types.Pointer(0.0)},
		&core.BoolField{Name: "active"},
	)
	variants.AddIndex("idx_variants_code", true, "code", "code != ''")
	if err := save(variants, p(ruleStaff), p(catalogWrite), p(catalogWrite), p(ruleAdmin)); err != nil {
		return err
	}

	// stock
	stock := core.NewBaseCollection(colStock)
	stock.Fields.Add(
		rel("hub", colHubs, true),
		rel("variant", colVariants, true),
		&core.NumberField{Name: "quantity", OnlyInt: true, Min: types.Pointer(0.0)},
	)
	stock.AddIndex("idx_stock_hub_variant", true, "hub, variant", "")
	if err := save(stock, adminOrHub, nil, nil, nil); err != nil {
		return err
	}

	// stock_ins
	stockIns := core.NewBaseCollection(colStockIns)
	stockIns.Fields.Add(
		rel("hub", colHubs, true),
		&core.TextField{Name: "note"},
		rel("by_staff", colStaff, false),
		&core.BoolField{Name: "by_superuser"},
		created(),
	)
	keeperRule := p(ruleAdmin + " || (" + ruleStaff + " && @request.auth.roles:each ?= 'stock_keeper')")
	if err := save(stockIns, keeperRule, nil, nil, nil); err != nil {
		return err
	}
	stockInItems := core.NewBaseCollection(colStockInItems)
	stockInItems.Fields.Add(
		rel("stock_in", colStockIns, true),
		rel("variant", colVariants, true),
		&core.NumberField{Name: "quantity", OnlyInt: true, Min: types.Pointer(1.0), Required: true},
	)
	if err := save(stockInItems, keeperRule, nil, nil, nil); err != nil {
		return err
	}

	// transfers
	transferRule := p(ruleAdmin + " || (" + ruleStaff + " && @request.auth.roles:each ?= 'stock_keeper' && (from_hub = @request.auth.hub || to_hub = @request.auth.hub))")
	transferItemRule := p(ruleAdmin + " || (" + ruleStaff + " && @request.auth.roles:each ?= 'stock_keeper' && (transfer.from_hub = @request.auth.hub || transfer.to_hub = @request.auth.hub))")
	transfers := core.NewBaseCollection(colTransfers)
	transfers.Fields.Add(
		rel("from_hub", colHubs, true),
		rel("to_hub", colHubs, true),
		&core.TextField{Name: "note"},
		rel("by_staff", colStaff, false),
		&core.BoolField{Name: "by_superuser"},
		created(),
	)
	if err := save(transfers, transferRule, nil, nil, nil); err != nil {
		return err
	}
	transferItems := core.NewBaseCollection(colTransferItems)
	transferItems.Fields.Add(
		rel("transfer", colTransfers, true),
		rel("variant", colVariants, true),
		&core.NumberField{Name: "quantity", OnlyInt: true, Min: types.Pointer(1.0), Required: true},
	)
	if err := save(transferItems, transferItemRule, nil, nil, nil); err != nil {
		return err
	}

	// sales
	saleRule := ruleAdmin + " || (" + ruleStaff + " && @request.auth.roles:each ?= 'seller' && %s = @request.auth.hub)"
	sales := core.NewBaseCollection(colSales)
	sales.Fields.Add(
		rel("hub", colHubs, true),
		rel("seller", colStaff, false),
		&core.TextField{Name: "client_name", Required: true},
		&core.TextField{Name: "client_phone", Required: true, Pattern: `^[0-9+ ]+$`},
		&core.FileField{Name: "receipt", MaxSelect: 1, MaxSize: 5 << 20, Required: true,
			MimeTypes: []string{"image/jpeg", "image/png", "image/webp", "image/heic"}},
		&core.BoolField{Name: "by_superuser"},
		intField("subtotal", false),
		&core.SelectField{Name: "discount_type", Values: []string{"none", "amount", "percent"}, MaxSelect: 1},
		intField("discount_value", false),
		intField("discount_amount", false),
		intField("total", false),
		&core.SelectField{Name: "status", Values: []string{"completed", "cancelled"}, MaxSelect: 1},
		&core.TextField{Name: "cancel_reason"},
		rel("cancelled_by", colStaff, false),
		&core.DateField{Name: "cancelled_at"},
		created(),
	)
	if err := save(sales, p(fmt.Sprintf(saleRule, "hub")), nil, nil, nil); err != nil {
		return err
	}
	saleItems := core.NewBaseCollection(colSaleItems)
	saleItems.Fields.Add(
		rel("sale", colSales, true),
		rel("variant", colVariants, true),
		&core.NumberField{Name: "quantity", OnlyInt: true, Min: types.Pointer(1.0), Required: true},
		intField("unit_price", false),
		intField("line_total", false),
	)
	if err := save(saleItems, p(fmt.Sprintf(saleRule, "sale.hub")), nil, nil, nil); err != nil {
		return err
	}

	// adjustments
	adjustments := core.NewBaseCollection(colAdjustments)
	adjustments.Fields.Add(
		rel("hub", colHubs, true),
		rel("variant", colVariants, true),
		intField("change", true),
		&core.TextField{Name: "reason", Required: true},
		rel("by_staff", colStaff, false),
		&core.BoolField{Name: "by_superuser"},
		created(),
	)
	if err := save(adjustments, p(ruleAdmin), nil, nil, nil); err != nil {
		return err
	}

	// stock_movements
	movements := core.NewBaseCollection(colMovements)
	movements.Fields.Add(
		rel("hub", colHubs, true),
		rel("variant", colVariants, true),
		intField("change", false),
		&core.SelectField{Name: "kind", MaxSelect: 1, Required: true,
			Values: []string{"stock_in", "transfer_out", "transfer_in", "sale", "sale_cancel", "adjustment"}},
		rel("ref_sale", colSales, false),
		rel("ref_transfer", colTransfers, false),
		rel("ref_stock_in", colStockIns, false),
		rel("ref_adjustment", colAdjustments, false),
		rel("by_staff", colStaff, false),
		&core.BoolField{Name: "by_superuser"},
		created(),
	)
	if err := save(movements, adminOrHub, nil, nil, nil); err != nil {
		return err
	}

	// seeds
	sr := core.NewRecord(settings)
	sr.Set("product_digits", 4)
	sr.Set("variant_digits", 2)
	sr.Set("next_product_number", 1)
	sr.Set("max_discount_percent", 20)
	sr.Set("currency", "")
	if err := app.Save(sr); err != nil {
		return err
	}

	hr := core.NewRecord(hubs)
	hr.Set("name", "Main hub")
	hr.Set("type", "main")
	hr.Set("active", true)
	if err := app.Save(hr); err != nil {
		return err
	}

	appSettings := app.Settings()
	appSettings.Meta.AppName = "PocketStock"
	appSettings.Batch.Enabled = true // the dashboard creates products and variants with one batch request
	return app.Save(appSettings)
}

func down(app core.App) error {
	for i := len(allCollections) - 1; i >= 0; i-- {
		c, err := app.FindCollectionByNameOrId(allCollections[i])
		if err != nil {
			continue // already missing
		}
		if err := app.Delete(c); err != nil {
			return err
		}
	}
	return nil
}
