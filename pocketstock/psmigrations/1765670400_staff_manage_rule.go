package psmigrations

import "github.com/pocketbase/pocketbase/core"

// Lets an admin staff member reset another staff member's password (and email) without the
// old password: PocketBase only waives oldPassword for superusers or holders of the manage rule.
func init() {
	core.AppMigrations.Register(func(app core.App) error {
		c, err := app.FindCollectionByNameOrId(colStaff)
		if err != nil {
			return err
		}
		rule := ruleAdmin
		c.ManageRule = &rule
		return app.Save(c)
	}, func(app core.App) error {
		c, err := app.FindCollectionByNameOrId(colStaff)
		if err != nil {
			return err
		}
		c.ManageRule = nil
		return app.Save(c)
	})
}
