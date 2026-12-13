package pocketstock

import (
	"github.com/pocketbase/pocketbase/tools/router"
)

// stockErr builds an API error whose data carries a machine readable code and params.
// PocketBase sanitizes raw error data in NewApiError, so Data is set after construction.
func stockErr(status int, code string, params map[string]any) *router.ApiError {
	e := router.NewApiError(status, code, nil)
	e.Data = map[string]any{"code": code, "params": params}
	return e
}
