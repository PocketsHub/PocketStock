package psmigrations

import (
	"github.com/pocketbase/pocketbase/core"
	"github.com/pocketbase/pocketbase/tools/types"
)

// Closes public sign-up on the default "users" collection: PocketStock signs staff in through the
// "staff" collection, so "users" is left unused and must not accept anonymous registrations.
func init() {
	core.AppMigrations.Register(func(app core.App) error {
		c, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return nil // removed by the owner: nothing to close
		}
		c.CreateRule = nil
		return app.Save(c)
	}, func(app core.App) error {
		c, err := app.FindCollectionByNameOrId("users")
		if err != nil {
			return nil
		}
		c.CreateRule = types.Pointer("") // the PocketBase default (public sign-up)
		return app.Save(c)
	})
}
