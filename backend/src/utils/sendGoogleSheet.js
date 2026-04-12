const GOOGLE_SCRIPT_URL = process.env.GOOGLE_SCRIPT_URL;

function mapRisk(riskLevel) {
  const value = String(riskLevel || "").trim().toLowerCase();

  if (value === "low") return "Low Risk";
  if (value === "medium") return "Medium Risk";
  if (value === "high") return "Highr Risk"; // or "High Risk"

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
    date: formatDateOnly(order),
    name: String(order.customerName || "").trim(),
    address: String(order.address || "").trim(),
    note: String(order.orderNote || "").trim(),
    isdOsd: mapISD(order.deliveryCharge),
    phone: String(order.phone || "").trim(),
    qn: sumQty(order.items),
    price: Number(order.productPrice || 0),
    dc: Number(order.deliveryCharge || 0),
    cod: Number(order.total || 0),
    fraudCheck: mapRisk(order.riskLevel),
    phoneCallVF: mapStatus(order.status),
  };
}

function buildUpdatePayload(order) {
  return {
    mode: "update_only",
    orderId: String(order.orderId || "").trim().toUpperCase(),
    isdOsd: mapISD(order.deliveryCharge),
    fraudCheck: mapRisk(order.riskLevel),
    phoneCallVF: mapStatus(order.status),
  };
}

async function postToGoogleSheet(payload) {
  if (!GOOGLE_SCRIPT_URL) {
    console.warn("GOOGLE_SCRIPT_URL is missing");
    return;
  }

  console.log("Sending to Google Sheet:", payload);
  console.log("Google Script URL:", GOOGLE_SCRIPT_URL);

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
}

export async function insertOrderToGoogleSheet(order) {
  try {
    await postToGoogleSheet(buildInsertPayload(order));
  } catch (error) {
    console.error("insertOrderToGoogleSheet error:", error.message);
  }
}

export async function sendToGoogleSheet(order) {
  try {
    await postToGoogleSheet(buildUpdatePayload(order));
  } catch (error) {
    console.error("sendToGoogleSheet error:", error.message);
  }
}