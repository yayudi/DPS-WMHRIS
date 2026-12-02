package http

import (
	"errors"
	"io"
	"net/http"

	inventory_dto "github.com/dps-wmhris/backend/internal/modules/inventory/application/dto"
	inventory_port "github.com/dps-wmhris/backend/internal/modules/inventory/port"
	"github.com/dps-wmhris/backend/internal/shared/utils"
	"github.com/gin-gonic/gin"
)

// ReplenishmentHandler exposes SKU-centric manual replenishment queue, transfer, and reconciliation endpoints.
type ReplenishmentHandler struct {
	replenishmentService inventory_port.ReplenishmentUseCase
}

// NewReplenishmentHandler creates a new ReplenishmentHandler.
func NewReplenishmentHandler(replenishmentService inventory_port.ReplenishmentUseCase) *ReplenishmentHandler {
	return &ReplenishmentHandler{
		replenishmentService: replenishmentService,
	}
}

// GetQueue returns aggregated SKU-centric replenishment queue items, tab counts, and filter facets.
func (h *ReplenishmentHandler) GetQueue(c *gin.Context) {
	var filter inventory_dto.ReplenishmentQueueFilter
	if err := c.ShouldBindQuery(&filter); err != nil {
		utils.ErrorResponse(c, http.StatusBadRequest, "errors.validation_error", "INVALID_QUERY")
		return
	}

	res, err := h.replenishmentService.GetQueue(c.Request.Context(), filter)
	if err != nil {
		utils.HandleDomainError(c, err)
		return
	}

	utils.SuccessDataResponse(c, http.StatusOK, res)
}

// ExecuteTransfer executes an atomic STORAGE -> DISPLAY transfer and runs FIFO/SLA order auto-release.
func (h *ReplenishmentHandler) ExecuteTransfer(c *gin.Context) {
	userID, ok := utils.RequireUserID(c)
	if !ok {
		return
	}

	reqPtr, ok := utils.BindAndValidate[inventory_dto.ReplenishmentTransferRequest](c)
	if !ok {
		return
	}

	res, err := h.replenishmentService.ExecuteTransfer(c.Request.Context(), userID, *reqPtr)
	if err != nil {
		utils.HandleDomainError(c, err)
		return
	}

	utils.SuccessResponse(c, http.StatusOK, "wms.replenishment.transfer_success", res)
}

// ReconcileAnomalies releases zero-deficit held orders whose display stock is already available.
func (h *ReplenishmentHandler) ReconcileAnomalies(c *gin.Context) {
	if _, ok := utils.RequireUserID(c); !ok {
		return
	}

	var req inventory_dto.ReplenishmentReconcileRequest
	if c.Request.Body != nil && c.Request.Body != http.NoBody {
		if err := c.ShouldBindJSON(&req); err != nil && !errors.Is(err, io.EOF) {
			utils.ErrorResponse(c, http.StatusBadRequest, "errors.validation_error", "INVALID_PAYLOAD")
			return
		}
	}

	res, err := h.replenishmentService.ReconcileAnomalies(c.Request.Context(), req)
	if err != nil {
		utils.HandleDomainError(c, err)
		return
	}

	utils.SuccessResponse(c, http.StatusOK, "wms.replenishment.reconcile_success", res)
}
