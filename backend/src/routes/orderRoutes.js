import { Router } from "express";
import {
  cancelOrder,
  checkOrderRisk,
  deleteOrder,
  getOrder,
  getOrderRiskDetails,
  listOrders,
  syncOrder,
  updateOrder,
} from "../controllers/orderController.js";
import { protect } from "../middleware/auth.js";

const router = Router();

router.post("/", syncOrder);
router.get("/", protect, listOrders);

// old direct phone-based route (keep it if you want)
router.get("/risk/:phone", protect, getOrderRiskDetails);

// new manual check route for one order row
router.post("/:id/check-risk", protect, checkOrderRisk);

// get saved risk details from order
router.get("/:id/risk-details", protect, getOrderRiskDetails);

router.get("/:id", protect, getOrder);
router.put("/:id", protect, updateOrder);
router.patch("/:id/cancel", protect, cancelOrder);
router.delete("/:id", protect, deleteOrder);

export default router;