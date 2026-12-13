package psmigrations

import "github.com/pocketbase/pocketbase/core"

// Makes sale receipts private files (a file token is required, so a leaked URL stops working once
// the token expires) and adds a 200x200 thumb so the sales list does not download full photos.
func init() {
	core.AppMigrations.Register(func(app core.App) error {
		return setReceiptField(app, true, []string{"200x200"})
	}, func(app core.App) error {
		return setReceiptField(app, false, nil)
	})
}

func setReceiptField(app core.App, protected bool, thumbs []string) error {
	c, err := app.FindCollectionByNameOrId(colSales)
	if err != nil {
		return err
	}
	f, ok := c.Fields.GetByName("receipt").(*core.FileField)
	if !ok {
		return nil
	}
	f.Protected = protected
	f.Thumbs = thumbs
	return app.Save(c)
}
