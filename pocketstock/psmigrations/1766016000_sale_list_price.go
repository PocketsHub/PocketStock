package psmigrations

import "github.com/pocketbase/pocketbase/core"

// Keeps the product's normal price next to the charged one (unit_price) on every sold item, so a price
// changed while selling stays visible. Items sold before this were always charged the normal price.
func init() {
	core.AppMigrations.Register(func(app core.App) error {
		c, err := app.FindCollectionByNameOrId(colSaleItems)
		if err != nil {
			return err
		}
		c.Fields.Add(&core.NumberField{Name: "list_price", OnlyInt: true})
		if err := app.Save(c); err != nil {
			return err
		}
		_, err = app.DB().NewQuery("UPDATE {{" + colSaleItems + "}} SET [[list_price]] = [[unit_price]]").Execute()
		return err
	}, func(app core.App) error {
		c, err := app.FindCollectionByNameOrId(colSaleItems)
		if err != nil {
			return err
		}
		c.Fields.RemoveByName("list_price")
		return app.Save(c)
	})
}
