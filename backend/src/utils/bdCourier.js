import axios from "axios";
import { normalizePhone } from "./normalizePhone.js";

const COURIER_KEYS = [
  "pathao",
  "steadfast",
  "parceldex",
  "redx",
  "paperfly",
  "carrybee",
];

export function getRiskLevel(successRatio = 0, reports = []) {
  const ratio = Number(successRatio || 0);
  const reportCount = Array.isArray(reports) ? reports.length : 0;

  // If fraud / complaint report exists, make it High
  if (reportCount > 0) return "High";

  if (ratio > 70) return "Low";
  if (ratio >= 50) return "Medium";
  return "High";
}

export function getRiskColorByLevel(level = "Unknown") {
  if (level === "Low") return "green";
  if (level === "Medium") return "yellow";
  if (level === "High") return "red";
  return "gray";
}

export async function fetchBdCourierRiskByPhone(rawPhone = "") {
  const phone = normalizePhone(rawPhone);

  if (!phone) {
    return {
      phone: "",
      riskLevel: "Unknown",
      riskColor: "gray",
      summary: {
        total_parcel: 0,
        success_parcel: 0,
        cancelled_parcel: 0,
        success_ratio: 0,
      },
      couriers: [],
      reports: [],
      raw: null,
    };
  }

  const apiKey = process.env.BDCOURIER_API_KEY;
  const url =
    process.env.BDCOURIER_API_URL || "https://api.bdcourier.com/courier-check";

  if (!apiKey) {
    throw new Error("BDCOURIER_API_KEY is missing");
  }

  let response;

  try {
    response = await axios.get(url, {
      params: { phone },
      headers: {
        Authorization: `Bearer ${apiKey}`,
        Accept: "application/json",
      },
      timeout: 15000,
    });
  } catch (error) {
    response = await axios.get(url, {
      params: { phone },
      headers: {
        "x-api-key": apiKey,
        Accept: "application/json",
      },
      timeout: 15000,
    });
  }

  const payload = response?.data || {};
  const data = payload?.data || {};
  const reports = Array.isArray(payload?.reports) ? payload.reports : [];

  const summary = data?.summary || {
    total_parcel: 0,
    success_parcel: 0,
    cancelled_parcel: 0,
    success_ratio: 0,
  };

  const couriers = COURIER_KEYS.map((key) => {
    const item = data?.[key];
    if (!item) return null;

    const total = Number(item.total_parcel || 0);
    const success = Number(item.success_parcel || 0);
    const cancelled = Number(item.cancelled_parcel || 0);

    const computedRatio =
      total > 0 ? Number(((success / total) * 100).toFixed(2)) : 0;

    return {
      key,
      name: item.name || key,
      logo: item.logo || "",
      total_parcel: total,
      success_parcel: success,
      cancelled_parcel: cancelled,
      success_ratio:
        item.success_ratio !== undefined
          ? Number(item.success_ratio)
          : computedRatio,
    };
  }).filter(Boolean);

  const summaryRatio =
    Number(summary.total_parcel || 0) > 0
      ? Number(
          (
            (Number(summary.success_parcel || 0) /
              Number(summary.total_parcel || 0)) *
            100
          ).toFixed(2)
        )
      : Number(summary.success_ratio || 0);

  const riskLevel = getRiskLevel(summaryRatio, reports);
  const riskColor = getRiskColorByLevel(riskLevel);

  return {
    phone,
    riskLevel,
    riskColor,
    summary: {
      total_parcel: Number(summary.total_parcel || 0),
      success_parcel: Number(summary.success_parcel || 0),
      cancelled_parcel: Number(summary.cancelled_parcel || 0),
      success_ratio: summaryRatio,
    },
    couriers,
    reports,
    raw: payload,
  };
}