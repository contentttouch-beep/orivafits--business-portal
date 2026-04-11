import Order from "../models/Order.js";
import Customer from "../models/Customer.js";
import cloudinary from "../config/cloudinary.js";
import { normalizePhone } from "../utils/normalizePhone.js";
import { sumItemQty } from "../utils/calc.js";
import { logAction } from "../utils/logAction.js";
import { fetchBdCourierRiskByPhone } from "../utils/bdCourier.js";
import { sendChangeRequestDiscord } from "../utils/changeRequestDiscordWebhook.js";
import { sendCancelOrderDiscord } from "../utils/cancelOrderDiscord.js";
import { processDiscordQueue } from "../utils/discordQueue.js";

function parseOrderDateText(orderDateText) {
  if (!orderDateText) return null;

  const text = String(orderDateText).trim();
  const match = text.match(
    /^(\d{1,2})\s+([A-Za-z]{3})\s+(\d{4}),\s+(\d{1,2}):(\d{2})\s*(AM|PM)$/i
  );

  if (!match) return null;

  const [, dayStr, monthStr, yearStr, hourStr, minuteStr, ampmRaw] = match;

  const months = {
    jan: 0,
    feb: 1,
    mar: 2,
    apr: 3,
    may: 4,
    jun: 5,
    jul: 6,
    aug: 7,
    sep: 8,
    oct: 9,
    nov: 10,
    dec: 11,
  };

  const month = months[monthStr.toLowerCase()];
  if (month === undefined) return null;

  const day = Number(dayStr);
  const year = Number(yearStr);
  let hour = Number(hourStr);
  const minute = Number(minuteStr);
  const ampm = ampmRaw.toUpperCase();

  if (ampm === "PM" && hour !== 12) hour += 12;
  if (ampm === "AM" && hour === 12) hour = 0;

  const utcMs = Date.UTC(year, month, day, hour - 6, minute, 0, 0);
  const date = new Date(utcMs);

  return Number.isNaN(date.getTime()) ? null : date;
}

async function syncCustomerFromOrder(order) {
  const phone = normalizePhone(order.phone);
  if (!phone) return;

  const confirmedOrders = await Order.find({
    normalizedPhone: phone,
    status: "CONFIRM",
  }).sort({ orderDate: 1 });

  const existing = await Customer.findOne({ phone });

  if (!confirmedOrders.length) {
    if (existing) {
      await existing.deleteOne();
    }
    return;
  }

  const latestConfirmed = confirmedOrders[confirmedOrders.length - 1] || order;

  const totalOrders = confirmedOrders.length;
  const totalQuantity = confirmedOrders.reduce(
    (sum, currentOrder) => sum + sumItemQty(currentOrder.items),
    0
  );
  const totalAmount = confirmedOrders.reduce(
    (sum, currentOrder) => sum + Number(currentOrder.total || 0),
    0
  );

  if (!existing) {
    await Customer.create({
      name: latestConfirmed.customerName || "",
      phone,
      rawPhone: latestConfirmed.phone || "",
      address: latestConfirmed.address || "",
      totalOrders,
      totalQuantity,
      totalAmount,
      firstOrderDate: confirmedOrders[0]?.orderDate || null,
      lastOrderDate: latestConfirmed.orderDate || null,
    });
    return;
  }

  existing.name = latestConfirmed.customerName || existing.name;
  existing.rawPhone = latestConfirmed.phone || existing.rawPhone;
  existing.address = latestConfirmed.address || existing.address;
  existing.totalOrders = totalOrders;
  existing.totalQuantity = totalQuantity;
  existing.totalAmount = totalAmount;
  existing.firstOrderDate =
    confirmedOrders[0]?.orderDate || existing.firstOrderDate;
  existing.lastOrderDate =
    confirmedOrders[confirmedOrders.length - 1]?.orderDate ||
    existing.lastOrderDate;

  await existing.save();
}

async function uploadBase64ToCloudinary(imageFileData) {
  if (!imageFileData) {
    return { imageUrl: "", imagePublicId: "" };
  }

  const uploaded = await cloudinary.uploader.upload(imageFileData, {
    folder: "orders",
  });

  return {
    imageUrl: uploaded.secure_url,
    imagePublicId: uploaded.public_id,
  };
}

function sanitizeItem(item = {}) {
  return {
    sku: String(item.sku || "").trim(),
    productName: String(item.productName || "").trim(),
    quantity: Math.max(1, Number(item.quantity || 1)),
    price: Math.max(0, Number(item.price || 0)),
    imageUrl: String(item.imageUrl || "").trim(),
    imagePublicId: String(item.imagePublicId || "").trim(),
    imageFileData:
      typeof item.imageFileData === "string" ? item.imageFileData : "",
  };
}

function isCloudinaryOrderImage(publicId = "") {
  return Boolean(publicId && publicId.startsWith("orders/"));
}

function buildRiskResponse(order) {
  return {
    _id: order._id,
    orderId: order.orderId,
    phone: order.phone,
    normalizedPhone: order.normalizedPhone,
    riskLevel: order.riskLevel || "Unknown",
    riskColor: order.riskColor || "gray",
    riskCheckedAt: order.riskCheckedAt || null,
    summary: order.riskSummary || {
      total_parcel: 0,
      success_parcel: 0,
      cancelled_parcel: 0,
      success_ratio: 0,
    },
    couriers: Array.isArray(order.riskCouriers) ? order.riskCouriers : [],
    reports: Array.isArray(order.riskReports) ? order.riskReports : [],
    raw: order.riskRaw || null,
  };
}

export async function syncOrder(req, res) {
  try {
    if (req.headers["x-sync-secret"] !== process.env.SYNC_SECRET) {
      return res.status(401).json({ message: "Invalid sync secret" });
    }

    const payload = { ...req.body };
    payload.normalizedPhone = normalizePhone(payload.phone);

    const parsedFromText = parseOrderDateText(payload.orderDateText);

    if (parsedFromText) {
      payload.orderDate = parsedFromText;
    } else if (payload.orderDate) {
      const parsedDate = new Date(payload.orderDate);
      payload.orderDate = Number.isNaN(parsedDate.getTime())
        ? new Date()
        : parsedDate;
    } else {
      payload.orderDate = new Date();
    }

    if (!Array.isArray(payload.items)) {
      payload.items = [];
    }

    payload.items = payload.items
      .map((item) => ({
        sku: String(item.sku || "").trim(),
        productName: String(item.productName || "").trim(),
        quantity: Math.max(1, Number(item.quantity || 1)),
        price: Math.max(0, Number(item.price || 0)),
        imageUrl: String(item.imageUrl || "").trim(),
        imagePublicId: String(item.imagePublicId || "").trim(),
      }))
      .filter((item) => item.sku || item.productName || item.imageUrl);

    payload.productPrice = payload.items.reduce(
      (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
      0
    );

    payload.deliveryCharge = Math.max(0, Number(payload.deliveryCharge || 0));
    payload.total = payload.productPrice + payload.deliveryCharge;

    if (!payload.status) payload.status = "NEW";
    if (payload.cancelComment === undefined) payload.cancelComment = "";

    const order = await Order.findOneAndUpdate(
      { orderId: payload.orderId },
      {
        ...payload,
        discordStatus: "pending",
        nextDiscordRetryAt: null,
        discordError: "",
      },
      {
        upsert: true,
        new: true,
        setDefaultsOnInsert: true,
      }
    );

    await syncCustomerFromOrder(order);

    processDiscordQueue().catch((error) => {
      console.error("processDiscordQueue trigger error:", error);
    });

    return res.status(201).json({
      message: "Order synced",
      orderId: order.orderId,
    });
  } catch (error) {
    console.error("syncOrder error:", error);
    return res.status(500).json({
      message: "Failed to sync order",
      error: error.message,
    });
  }
}

export async function listOrders(req, res) {
  try {
    const { search = "" } = req.query;

    const filter = search
      ? {
          $or: [
            { orderId: new RegExp(search, "i") },
            { customerName: new RegExp(search, "i") },
            { phone: new RegExp(search, "i") },
          ],
        }
      : {};

    const orders = await Order.find(filter).lean();

    orders.sort((a, b) => {
      const aNum = Number(String(a.orderId || "").replace(/\D/g, ""));
      const bNum = Number(String(b.orderId || "").replace(/\D/g, ""));
      return bNum - aNum;
    });

    return res.json(orders);
  } catch (error) {
    console.error("listOrders error:", error);
    return res.status(500).json({
      message: "Failed to load orders",
      error: error.message,
    });
  }
}

export async function getOrder(req, res) {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    return res.json(order);
  } catch (error) {
    console.error("getOrder error:", error);
    return res.status(500).json({
      message: "Failed to load order",
      error: error.message,
    });
  }
}

export async function checkOrderRisk(req, res) {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const phone = normalizePhone(order.phone);

    if (!phone) {
      return res.status(400).json({
        message: "Order phone is invalid",
      });
    }

    const riskData = await fetchBdCourierRiskByPhone(phone);

    order.riskPhone = riskData.phone || phone;
    order.riskLevel = riskData.riskLevel || "Unknown";
    order.riskColor = riskData.riskColor || "gray";
    order.riskCheckedAt = new Date();

    order.riskSummary = {
      total_parcel: Number(riskData?.summary?.total_parcel || 0),
      success_parcel: Number(riskData?.summary?.success_parcel || 0),
      cancelled_parcel: Number(riskData?.summary?.cancelled_parcel || 0),
      success_ratio: Number(riskData?.summary?.success_ratio || 0),
    };

    order.riskCouriers = Array.isArray(riskData.couriers)
      ? riskData.couriers.map((item) => ({
          key: item.key || "",
          name: item.name || "",
          logo: item.logo || "",
          total_parcel: Number(item.total_parcel || 0),
          success_parcel: Number(item.success_parcel || 0),
          cancelled_parcel: Number(item.cancelled_parcel || 0),
          success_ratio: Number(item.success_ratio || 0),
        }))
      : [];

    order.riskReports = Array.isArray(riskData.reports)
      ? riskData.reports.map((item) => ({
          id: item.id || "",
          name: item.name || "",
          details: item.details || "",
          created_at: item.created_at || "",
          courierLogo: item.courierLogo || "",
          courierName: item.courierName || "",
        }))
      : [];

    order.riskRaw = riskData.raw || null;

    await order.save();

    try {
      await logAction({
        userName: req.user?.name || "Unknown User",
        action: `Check Risk ${order.orderId} | ${order.riskLevel}`,
        ipAddress: req.ip,
      });
    } catch (logError) {
      console.error("logAction failed:", logError.message);
    }

    return res.json({
      message: "Risk checked successfully",
      orderId: order.orderId,
      risk: buildRiskResponse(order),
    });
  } catch (error) {
    console.error(
      "checkOrderRisk error:",
      error?.response?.data || error.message
    );

    return res.status(500).json({
      message: "Failed to check courier risk",
      error: error?.response?.data || error.message,
    });
  }
}

export async function getOrderRiskDetails(req, res) {
  try {
    if (req.params.phone) {
      const { phone } = req.params;
      const riskData = await fetchBdCourierRiskByPhone(phone);
      return res.json(riskData);
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    return res.json(buildRiskResponse(order));
  } catch (error) {
    console.error(
      "getOrderRiskDetails error:",
      error?.response?.data || error.message
    );

    return res.status(500).json({
      message: "Failed to fetch courier risk details",
      error: error?.response?.data || error.message,
    });
  }
}

export async function updateOrder(req, res) {
  try {
    const {
      acId,
      customerName,
      address,
      orderNote,
      deliveryCharge,
      items = [],
      removedImages = [],
      sendDiscord = false,
      status,
    } = req.body;

    console.log("updateOrder req.body:", {
      orderId: req.params.id,
      acId,
      customerName,
      address,
      orderNote,
      deliveryCharge,
      status,
      sendDiscord,
      itemsIsArray: Array.isArray(items),
      itemsCount: Array.isArray(items) ? items.length : 0,
      removedImagesIsArray: Array.isArray(removedImages),
      removedImagesCount: Array.isArray(removedImages) ? removedImages.length : 0,
    });

    const oldOrder = await Order.findById(req.params.id);

    if (!oldOrder) {
      return res.status(404).json({ message: "Order not found" });
    }

    if (Array.isArray(removedImages)) {
      for (const publicId of removedImages) {
        if (!isCloudinaryOrderImage(publicId)) continue;

        try {
          await cloudinary.uploader.destroy(publicId);
        } catch (error) {
          console.error("Cloudinary delete failed:", publicId, error.message);
        }
      }
    }

    const finalItems = [];

    for (const rawItem of Array.isArray(items) ? items : []) {
      const item = sanitizeItem(rawItem);

      let imageUrl = item.imageUrl;
      let imagePublicId = item.imagePublicId;

      if (item.imageFileData) {
        try {
          if (isCloudinaryOrderImage(item.imagePublicId)) {
            try {
              await cloudinary.uploader.destroy(item.imagePublicId);
            } catch (error) {
              console.error(
                "Old image delete failed:",
                item.imagePublicId,
                error.message
              );
            }
          }

          const uploaded = await uploadBase64ToCloudinary(item.imageFileData);
          imageUrl = uploaded.imageUrl;
          imagePublicId = uploaded.imagePublicId;
        } catch (uploadError) {
          console.error("Cloudinary upload failed:", uploadError);
          return res.status(400).json({
            message: "Image upload failed",
            error: uploadError.message,
          });
        }
      }

      finalItems.push({
        sku: item.sku,
        productName: item.productName,
        quantity: item.quantity,
        price: item.price,
        imageUrl,
        imagePublicId,
      });
    }

    const cleanItems = finalItems.filter((item) => {
      const hasSomeValue =
        item.sku ||
        item.productName ||
        item.imageUrl ||
        Number(item.quantity || 0) > 0 ||
        Number(item.price || 0) > 0;

      return Boolean(hasSomeValue);
    });

    const productPrice = cleanItems.reduce(
      (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
      0
    );

    const totalQty = cleanItems.reduce(
      (sum, item) => sum + Number(item.quantity || 0),
      0
    );

    const finalDeliveryCharge = Math.max(0, Number(deliveryCharge || 0));
    const total = productPrice + finalDeliveryCharge;

    oldOrder.acId = acId || "";
    oldOrder.customerName = customerName || oldOrder.customerName;
    oldOrder.address = address || "";
    oldOrder.orderNote = orderNote || "";
    oldOrder.deliveryCharge = finalDeliveryCharge;
    oldOrder.productPrice = productPrice;
    oldOrder.total = total;
    oldOrder.items = cleanItems;

    if (status && ["NEW", "CONFIRM", "HOLD", "CANCEL"].includes(status)) {
      oldOrder.status = status;
    }

    await oldOrder.save();
    await syncCustomerFromOrder(oldOrder);

    try {
      await logAction({
        userName: req.user?.name || "Unknown User",
        action: `Edit Order ${oldOrder.orderId} | Qty ${totalQty}`,
        ipAddress: req.ip,
      });
    } catch (logError) {
      console.error("logAction failed:", logError.message);
    }

    if (sendDiscord) {
      try {
        await sendChangeRequestDiscord(oldOrder);
      } catch (discordError) {
        console.error(
          "sendChangeRequestDiscord failed:",
          discordError.message
        );
      }
    }

    return res.json({
      ...oldOrder.toObject(),
      totalQuantity: totalQty,
    });
  } catch (error) {
    console.error("updateOrder error full:", error);
    return res.status(500).json({
      message: "Failed to update order",
      error: error.message,
      stack: process.env.NODE_ENV !== "production" ? error.stack : undefined,
    });
  }
}

export async function cancelOrder(req, res) {
  try {
    const { cancelComment } = req.body;

    if (!String(cancelComment || "").trim()) {
      return res.status(400).json({
        message: "Cancel comment is required",
      });
    }

    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    order.status = "CANCEL";
    order.cancelComment = String(cancelComment).trim();

    await order.save();

    await syncCustomerFromOrder(order);

    try {
      await logAction({
        userName: req.user?.name || "Unknown User",
        action: `Cancel Order ${order.orderId}`,
        ipAddress: req.ip,
      });
    } catch (logError) {
      console.error("logAction failed:", logError.message);
    }

    try {
      await sendCancelOrderDiscord(order);
    } catch (discordError) {
      console.error("sendCancelOrderDiscord failed:", discordError.message);
    }

    return res.json({
      message: "Order cancelled successfully",
      order,
    });
  } catch (error) {
    console.error("cancelOrder error:", error);
    return res.status(500).json({
      message: "Failed to cancel order",
      error: error.message,
    });
  }
}

export async function deleteOrder(req, res) {
  try {
    const order = await Order.findById(req.params.id);

    if (!order) {
      return res.status(404).json({ message: "Order not found" });
    }

    const phone = order.normalizedPhone;

    for (const item of order.items || []) {
      if (!isCloudinaryOrderImage(item.imagePublicId)) continue;

      try {
        await cloudinary.uploader.destroy(item.imagePublicId);
      } catch (error) {
        console.error(
          "Cloudinary delete failed while deleting order:",
          item.imagePublicId,
          error.message
        );
      }
    }

    await order.deleteOne();

    if (phone) {
      const orders = await Order.find({
        normalizedPhone: phone,
        status: "CONFIRM",
      }).sort({
        orderDate: 1,
      });

      const customer = await Customer.findOne({ phone });

      if (customer) {
        if (!orders.length) {
          await customer.deleteOne();
        } else {
          customer.totalOrders = orders.length;
          customer.totalQuantity = orders.reduce(
            (sum, currentOrder) => sum + sumItemQty(currentOrder.items),
            0
          );
          customer.totalAmount = orders.reduce(
            (sum, currentOrder) => sum + Number(currentOrder.total || 0),
            0
          );
          customer.firstOrderDate = orders[0].orderDate;
          customer.lastOrderDate = orders[orders.length - 1].orderDate;
          await customer.save();
        }
      }
    }

    try {
      await logAction({
        userName: req.user?.name || "Unknown User",
        action: `Delete Order ${order.orderId}`,
        ipAddress: req.ip,
      });
    } catch (logError) {
      console.error("logAction failed:", logError.message);
    }

    return res.json({ message: "Order deleted" });
  } catch (error) {
    console.error("deleteOrder error:", error);
    return res.status(500).json({
      message: "Failed to delete order",
      error: error.message,
    });
  }
}