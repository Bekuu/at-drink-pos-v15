// Netlify Function: Midtrans Payment Notification Webhook
// URL untuk didaftarkan di Midtrans Dashboard -> Settings -> Payment Notification URL:
// https://<domain-netlify-kamu>.netlify.app/.netlify/functions/midtrans-webhook

const crypto = require("crypto");

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, body: "" };
  }
  if (event.httpMethod !== "POST") {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: true,
        message: "At drink Midtrans Webhook Active",
      }),
    };
  }

  try {
    const payload = JSON.parse(event.body || "{}");
    const serverKey = (process.env.MIDTRANS_SERVER_KEY || "").trim();

    if (serverKey && payload.signature_key) {
      const raw =
        String(payload.order_id || "") +
        String(payload.status_code || "") +
        String(payload.gross_amount || "") +
        serverKey;
      const expectedSig = crypto.createHash("sha512").update(raw).digest("hex");
      if (expectedSig !== payload.signature_key) {
        return {
          statusCode: 403,
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            ok: false,
            error: "Invalid Midtrans signature_key",
          }),
        };
      }
    }

    console.log("Midtrans Webhook Notification:", {
      order_id: payload.order_id,
      transaction_status: payload.transaction_status,
      gross_amount: payload.gross_amount,
      payment_type: payload.payment_type,
    });

    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: true,
        received: true,
        order_id: payload.order_id || null,
        transaction_status: payload.transaction_status || null,
      }),
    };
  } catch (err) {
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, warning: "Malformed JSON ignored" }),
    };
  }
};
