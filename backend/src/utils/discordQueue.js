import Order from "../models/Order.js";
import { sendDiscordOrderWebhook } from "./sendDiscordOrderWebhook.js";

let isProcessingQueue = false;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function cleanText(text = "") {
  return String(text).replace(/\s+/g, " ").trim();
}

function isValidImageUrl(url = "") {
  return /^https?:\/\/.+/i.test(cleanText(url));
}

function getFirstValidImageUrl(order) {
  if (!Array.isArray(order?.items)) return "";

  for (const item of order.items) {
    const imageUrl = cleanText(item?.imageUrl || "");
    if (isValidImageUrl(imageUrl)) {
      return imageUrl;
    }
  }

  return "";
}

function validateOrderForDiscord(order) {
  const errors = [];

  if (!cleanText(order?.orderId)) errors.push("orderId missing");
  if (!cleanText(order?.customerName)) errors.push("customerName missing");
  if (!cleanText(order?.phone)) errors.push("phone missing");
  if (!cleanText(order?.address)) errors.push("address missing");

  if (!Array.isArray(order?.items) || order.items.length === 0) {
    errors.push("items missing");
  }

  if (order?.total == null || Number.isNaN(Number(order.total))) {
    errors.push("total missing");
  }

  const imageUrl = getFirstValidImageUrl(order);
  if (!imageUrl) {
    errors.push("valid image missing");
  }

  return {
    ok: errors.length === 0,
    errors,
  };
}

function getRetryAfter15Seconds() {
  return new Date(Date.now() + 15000);
}

export async function processDiscordQueue() {
  if (isProcessingQueue) return;
  isProcessingQueue = true;

  try {
    while (true) {
      const now = new Date();

      const order = await Order.findOneAndUpdate(
        {
          $or: [
            { discordStatus: "pending" },
            {
              discordStatus: "failed",
              nextDiscordRetryAt: { $lte: now },
            },
          ],
        },
        {
          $set: {
            discordStatus: "processing",
            discordError: "",
          },
          $inc: {
            discordAttempts: 1,
          },
        },
        {
          sort: { createdAt: 1 },
          new: true,
        }
      );

      if (!order) break;

      const validation = validateOrderForDiscord(order);

      if (!validation.ok) {
        await Order.findByIdAndUpdate(order._id, {
          $set: {
            discordStatus: "failed",
            discordError: validation.errors.join(", "),
            nextDiscordRetryAt: getRetryAfter15Seconds(),
          },
        });

        console.log(
          `⏳ Order ${order.orderId} not ready. Recheck after 15s.`
        );

        await sleep(300);
        continue;
      }

      try {
        await sendDiscordOrderWebhook(order);

        await Order.findByIdAndUpdate(order._id, {
          $set: {
            discordStatus: "sent",
            discordSentAt: new Date(),
            discordError: "",
            nextDiscordRetryAt: null,
          },
        });

        console.log(`✅ Discord sent for order ${order.orderId}`);
      } catch (error) {
        await Order.findByIdAndUpdate(order._id, {
          $set: {
            discordStatus: "failed",
            discordError: error?.message || "Discord send failed",
            nextDiscordRetryAt: getRetryAfter15Seconds(),
          },
        });

        console.error(
          `❌ Discord send failed for ${order.orderId}:`,
          error?.message || error
        );
      }

      await sleep(1000);
    }
  } finally {
    isProcessingQueue = false;
  }
}