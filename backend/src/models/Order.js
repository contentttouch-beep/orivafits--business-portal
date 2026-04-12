import mongoose from "mongoose";

const itemSchema = new mongoose.Schema(
  {
    sku: { type: String, default: "" },
    productName: { type: String, default: "" },
    quantity: { type: Number, default: 1 },
    price: { type: Number, default: 0 },
    imageUrl: { type: String, default: "" },
    imagePublicId: { type: String, default: "" },
  },
  { _id: false }
);

const riskCourierSchema = new mongoose.Schema(
  {
    key: { type: String, default: "" },
    name: { type: String, default: "" },
    logo: { type: String, default: "" },
    total_parcel: { type: Number, default: 0 },
    success_parcel: { type: Number, default: 0 },
    cancelled_parcel: { type: Number, default: 0 },
    success_ratio: { type: Number, default: 0 },
  },
  { _id: false }
);

const riskReportSchema = new mongoose.Schema(
  {
    id: { type: String, default: "" },
    name: { type: String, default: "" },
    details: { type: String, default: "" },
    created_at: { type: String, default: "" },
    courierLogo: { type: String, default: "" },
    courierName: { type: String, default: "" },
  },
  { _id: false }
);

const riskSummarySchema = new mongoose.Schema(
  {
    total_parcel: { type: Number, default: 0 },
    success_parcel: { type: Number, default: 0 },
    cancelled_parcel: { type: Number, default: 0 },
    success_ratio: { type: Number, default: 0 },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderId: { type: String, required: true, unique: true },
    acId: { type: String, default: "" },

    customerName: { type: String, default: "" },
    phone: { type: String, default: "" },
    normalizedPhone: { type: String, index: true, default: "" },
    address: { type: String, default: "" },

    // Customer note from source/order
    orderNote: { type: String, default: "" },

    // Internal editable change note from dashboard edit form
    changeComment: { type: String, default: "" },

    productPrice: { type: Number, default: 0 },
    deliveryCharge: { type: Number, default: 0 },
    total: { type: Number, default: 0 },

    deliveryText: { type: String, default: "" },
    paymentMethod: { type: String, default: "" },
    source: { type: String, default: "" },

    orderDateText: { type: String, default: "" },
    orderDate: { type: Date, index: true },

    items: {
      type: [itemSchema],
      default: [],
    },

    status: {
      type: String,
      enum: ["NEW", "CONFIRM", "HOLD", "CANCEL"],
      default: "NEW",
    },

    cancelComment: {
      type: String,
      default: "",
    },

    riskLevel: {
      type: String,
      enum: ["Unknown", "Low", "Medium", "High"],
      default: "Unknown",
    },

    riskColor: {
      type: String,
      enum: ["gray", "green", "yellow", "red"],
      default: "gray",
    },

    riskCheckedAt: {
      type: Date,
      default: null,
    },

    riskPhone: {
      type: String,
      default: "",
    },

    riskSummary: {
      type: riskSummarySchema,
      default: () => ({
        total_parcel: 0,
        success_parcel: 0,
        cancelled_parcel: 0,
        success_ratio: 0,
      }),
    },

    riskCouriers: {
      type: [riskCourierSchema],
      default: [],
    },

    riskReports: {
      type: [riskReportSchema],
      default: [],
    },

    riskRaw: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },

    discordStatus: {
      type: String,
      enum: ["pending", "processing", "sent", "failed"],
      default: "pending",
      index: true,
    },

    discordAttempts: {
      type: Number,
      default: 0,
    },

    discordSentAt: {
      type: Date,
      default: null,
    },

    discordError: {
      type: String,
      default: "",
    },

    nextDiscordRetryAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

export default mongoose.model("Order", orderSchema);