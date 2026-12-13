package psmigrations

import "github.com/pocketbase/pocketbase/core"

// Makes the client's name, phone and the receipt photo optional on sales.
// The phone keeps its format check whenever one is given.
func init() {
	core.AppMigrations.Register(func(app core.App) error {
		return setSaleClientRequired(app, false)
	}, func(app core.App) error {
		return setSaleClientRequired(app, true)
	})
}

func setSaleClientRequired(app core.App, required bool) error {
	c, err := app.FindCollectionByNameOrId(colSales)
	if err != nil {
		return err
	}
	if f, ok := c.Fields.GetByName("client_name").(*core.TextField); ok {
		f.Required = required
	}
	if f, ok := c.Fields.GetByName("client_phone").(*core.TextField); ok {
		f.Required = required
	}
	if f, ok := c.Fields.GetByName("receipt").(*core.FileField); ok {
		f.Required = required
	}
	return app.Save(c)
}
