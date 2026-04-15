const GOOGLE_SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL;

function mapRisk(riskLevel) {
  const value = String(riskLevel || "").trim().toLowerCase();

  if (value === "low") return "Low Risk";
  if (value === "medium") return "Medium Risk";
  if (value === "high") return "High Risk";

  return "";
}

function mapStatus(status) {
  const value = String(status || "").trim().toLowerCase();

  if (value === "confirm") return "Verified";
  if (value === "hold") return "Pending";
  if (value === "cancel" || value === "cancle") return "Declined";

  return "";
}

function mapISD(deliveryCharge) {
  const dc = Number(deliveryCharge || 0);

  if (dc === 50) return "ISD";
  if (dc === 100) return "OSD";

  return "";
}

function sumQty(items = []) {
  return (Array.isArray(items) ? items : []).reduce(
    (sum, item) => sum + Number(item?.quantity || 0),
    0
  );
}

function formatDateOnly(order) {
  if (order?.orderDateText) {
    const raw = String(order.orderDateText).trim();
    const datePart = raw.split(",")[0]?.trim();
    if (datePart) return datePart;
  }

  const d = order?.orderDate ? new Date(order.orderDate) : new Date();
  if (Number.isNaN(d.getTime())) return "";

  const months = [
    "Jan", "Feb", "Mar", "Apr", "May", "Jun",
    "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
  ];

  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function buildInsertPayload(order) {
  return {
    mode: "insert_or_update",
    orderId: String(order.orderId || "").trim().toUpperCase(),
    date: formatDateOnly(order),                    // A
    name: String(order.customerName || "").trim(), // C
    address: String(order.address || "").trim(),   // D
    note: String(order.orderNote || "").trim(),    // E
    isdOsd: mapISD(order.deliveryCharge),          // F
    phone: String(order.phone || "").trim(),       // G
    qn: sumQty(order.items),                       // H
    price: Number(order.productPrice || 0),        // I
    dc: Number(order.deliveryCharge || 0),         // J
    cod: Number(order.total || 0),                 // K
    fraudCheck: mapRisk(order.riskLevel),          // L
    phoneCallVF: mapStatus(order.status),          // M
  };
}

function buildUpdatePayload(order) {
  return {
    mode: "update_only",
    orderId: String(order.orderId || "").trim().toUpperCase(),
    address: String(order.address || "").trim(),   // D
    isdOsd: mapISD(order.deliveryCharge),          // F
    qn: sumQty(order.items),                       // H
    price: Number(order.productPrice || 0),        // I
    dc: Number(order.deliveryCharge || 0),         // J
    cod: Number(order.total || 0),                 // K
    fraudCheck: mapRisk(order.riskLevel),          // L
    phoneCallVF: mapStatus(order.status),          // M
  };
}

async function postToGoogleSheet(payload) {
  if (!GOOGLE_SCRIPT_URL) {
    console.warn("GOOGLE_SCRIPT_URL is missing");
    return;
  }

  console.log("Sending to Google Sheet payload:", payload);

  const response = await fetch(GOOGLE_SCRIPT_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text().catch(() => "");

  console.log("Google Sheet HTTP status:", response.status);
  console.log("Google Sheet response:", text);

  if (!response.ok) {
    throw new Error(`Google Sheet sync failed: ${response.status} ${text}`);
  }

  return text;
}

export async function insertOrderToGoogleSheet(order) {
  try {
    const payload = buildInsertPayload(order);
    console.log("Insert payload:", payload);
    await postToGoogleSheet(payload);
  } catch (error) {
    console.error("insertOrderToGoogleSheet error:", error.message);
  }
}

export async function sendToGoogleSheet(order) {
  try {
    const payload = buildUpdatePayload(order);
    console.log("Update payload:", payload);
    await postToGoogleSheet(payload);
  } catch (error) {
    console.error("sendToGoogleSheet error:", error.message);
  }
}