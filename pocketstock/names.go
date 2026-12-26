// Package pocketstock contains the PocketStock stock-tracking logic built on top of PocketBase.
package pocketstock

// Collection names.
const (
	ColSettings      = "stock_settings"
	ColHubs          = "hubs"
	ColStaff         = "staff"
	ColProducts      = "products"
	ColVariants      = "variants"
	ColStock         = "stock"
	ColMovements     = "stock_movements"
	ColStockIns      = "stock_ins"
	ColStockInItems  = "stock_in_items"
	ColTransfers     = "transfers"
	ColTransferItems = "transfer_items"
	ColSales         = "sales"
	ColSaleItems     = "sale_items"
	ColAdjustments   = "adjustments"
)

// Staff roles.
const (
	RoleAdmin       = "admin"
	RoleStockKeeper = "stock_keeper"
	RoleSeller      = "seller"
)

// Stock movement kinds.
const (
	KindStockIn     = "stock_in"
	KindTransferOut = "transfer_out"
	KindTransferIn  = "transfer_in"
	KindSale        = "sale"
	KindSaleCancel  = "sale_cancel"
	KindAdjustment  = "adjustment"
)

// Error codes returned by the API (snake_case of the constant name).
const (
	ErrInsufficientStock    = "insufficient_stock"
	ErrInvalidLines         = "invalid_lines"
	ErrForbiddenRole        = "forbidden_role"
	ErrWrongHub             = "wrong_hub"
	ErrSameHub              = "same_hub"
	ErrInactiveHub          = "inactive_hub"
	ErrInactiveVariant      = "inactive_variant"
	ErrDiscountTooHigh      = "discount_too_high"
	ErrPriceTooLow          = "price_too_low"
	ErrReceiptRequired      = "receipt_required"
	ErrSaleAlreadyCancelled = "sale_already_cancelled"
	ErrLastAdmin            = "last_admin"
	ErrMainHubExists        = "main_hub_exists"
	ErrMainHubLocked        = "main_hub_locked"
	ErrHubInUse             = "hub_in_use"
	ErrDigitsLocked         = "digits_locked"
	ErrInvalidPrefix        = "invalid_prefix"
	ErrHubRequired          = "hub_required"
	ErrInactiveStaff        = "inactive_staff"
	ErrInvalidInput         = "invalid_input"
	ErrNotFound             = "not_found"
	ErrUnauthorized         = "unauthorized"
	ErrStaffInUse           = "staff_in_use"
)

// ErrorCodes lists every error code.
var ErrorCodes = []string{
	ErrInsufficientStock, ErrInvalidLines, ErrForbiddenRole, ErrWrongHub, ErrSameHub,
	ErrInactiveHub, ErrInactiveVariant, ErrDiscountTooHigh, ErrReceiptRequired,
	ErrSaleAlreadyCancelled, ErrLastAdmin, ErrMainHubExists, ErrMainHubLocked, ErrHubInUse,
	ErrDigitsLocked, ErrInvalidPrefix, ErrHubRequired, ErrInactiveStaff, ErrInvalidInput, ErrNotFound, ErrUnauthorized,
	ErrStaffInUse, ErrPriceTooLow,
}

// Rule fragments shared by collection API rules.
const (
	ruleStaff = "@request.auth.collectionName = 'staff' && @request.auth.active = true"
	ruleAdmin = ruleStaff + " && @request.auth.roles:each ?= 'admin'"
)
