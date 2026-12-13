package pocketstock

import (
	"errors"
	"fmt"

	"github.com/pocketbase/pocketbase/core"
	"github.com/spf13/cobra"
)

// newAdminCmd returns the `admin` command group (admin create <username> <password> <name>).
func newAdminCmd(app core.App) *cobra.Command {
	root := &cobra.Command{Use: "admin", Short: "Manage PocketStock admins"}
	root.AddCommand(&cobra.Command{
		Use:          "create <username> <password> <name>",
		Short:        "Creates an active admin staff account",
		SilenceUsage: true,
		RunE: func(c *cobra.Command, args []string) error {
			if len(args) != 3 {
				return errors.New("expected arguments: <username> <password> <name>")
			}
			// a fresh install has only run the system migrations (app migrations run on serve),
			// so apply the pending ones first; this is a no-op when they already ran
			if err := app.RunAllMigrations(); err != nil {
				return fmt.Errorf("failed to run migrations: %w", err)
			}
			col, err := app.FindCachedCollectionByNameOrId(ColStaff)
			if err != nil {
				return fmt.Errorf("failed to fetch %q collection: %w", ColStaff, err)
			}
			r := core.NewRecord(col)
			r.Set("username", args[0])
			r.Set("name", args[2])
			r.Set("roles", []string{RoleAdmin})
			r.Set("active", true)
			r.Set("language", "en")
			r.Set("password", args[1])
			r.Set("passwordConfirm", args[1])
			if err := app.Save(r); err != nil {
				return fmt.Errorf("failed to create admin: %w", err)
			}
			fmt.Fprintf(c.OutOrStdout(), "Created admin %s (id: %s)\n", args[0], r.Id)
			return nil
		},
	})
	return root
}
