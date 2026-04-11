import axios from "axios";

function clean(value) {
  return value === undefined || value === null || value === "" ? "-" : String(value);
}

export async function sendChangeRequestDiscord(order) {
  try {
    const webhook = process.env.DISCORD_CHANGE_REQUEST_WEBHOOK_URL;

    if (!webhook) {
      console.error("DISCORD_CHANGE_REQUEST_WEBHOOK_URL is missing");
      return;
    }

    const items = Array.isArray(order.items) ? order.items : [];

    const totalQty = items.reduce(
      (sum, item) => sum + Number(item.quantity || 0),
      0
    );

    const imageUrls = items
      .map((item) => item?.imageUrl)
      .filter((url) => url && String(url).trim() !== "");

    const body = [
      "📦 Order Change Request",
       "", 
      `Change-ID: **${clean(order.acId)}**`,
      `Order-ID: **${clean(order.orderId)}**`,
      `Name: ${clean(order.customerName)}`,
      `Address: ${clean(order.address)}`,
      `Phone: ${clean(order.phone)}`,
      "",
      `Price: ${clean(order.productPrice)}`,
      `DC: ${clean(order.deliveryCharge)}`,
      `COD: ${clean(order.total)}`,
      "",
      `Note: **${clean(order.orderNote)}**`,
    ].join("\n");

    const embeds = imageUrls.slice(0, 10).map((url, index) => ({
      title: `Image ${index + 1}`,
      image: {
        url: url,
      },
    }));

    await axios.post(
      webhook,
      {
        content: body,
        embeds,
      },
      {
        headers: {
          "Content-Type": "application/json",
        },
      }
    );

    console.log("Discord change request sent ✅");
  } catch (error) {
    console.error(
      "Discord change request error:",
      error.response?.data || error.message
    );
  }
}