import axios from "axios";

function clean(value) {
  return value === undefined || value === null || value === ""
    ? "-"
    : String(value).trim();
}

export async function sendCancelOrderDiscord(order) {
  try {
    const webhook = process.env.DISCORD_CANCLE_REQUEST_WEBHOOK_URL;

    if (!webhook) {
      console.error("DISCORD_CANCLE_REQUEST_WEBHOOK_URL is missing");
      return;
    }

    const body = [
      `**${clean(order.orderId)}** cancel ❌`,
      `Note: **${clean(order.cancelComment)}**`,
    ].join("\n");

    await axios.post(
      webhook,
      { content: body },
      {
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    console.log("Cancel order discord sent ✅");
  } catch (error) {
    console.error(
      "Cancel order discord error:",
      error.response?.data || error.message
    );
  }
}