// Netlify Function: Midtrans Core API QRIS Dynamic Charge & Real-Time Status Check
// Zero external dependencies (uses built-in Node 18+ fetch)

const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Content-Type": "application/json",
};

exports.handler = async (event) => {
  if (event.httpMethod === "OPTIONS") {
    return { statusCode: 204, headers: CORS_HEADERS, body: "" };
  }

  try {
    const body = event.body ? JSON.parse(event.body) : {};
    const qs = event.queryStringParameters || {};
    const action = body.action || qs.action || "charge";

    const serverKey = (
      process.env.MIDTRANS_SERVER_KEY ||
      body.serverKey ||
      ""
    ).trim();
    const isProduction =
      process.env.MIDTRANS_IS_PRODUCTION === "true" ||
      body.isProduction === true;

    if (!serverKey) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: false,
          error:
            "MIDTRANS_SERVER_KEY belum diisi di Pengaturan Booth atau Environment Variables Netlify.",
        }),
      };
    }

    const baseUrl = isProduction
      ? "https://api.midtrans.com"
      : "https://api.sandbox.midtrans.com";
    const authHeader =
      "Basic " + Buffer.from(serverKey + ":").toString("base64");

    if (action === "ping") {
      // Test credentials by querying a dummy order ID (404 means auth succeeded; 401 means invalid key)
      const pingResp = await fetch(`${baseUrl}/v2/ATDRINK-PING-CHECK/status`, {
        method: "GET",
        headers: {
          Accept: "application/json",
          Authorization: authHeader,
        },
      });
      if (pingResp.status === 401) {
        return {
          statusCode: 401,
          headers: CORS_HEADERS,
          body: JSON.stringify({
            ok: false,
            error:
              "Server Key Midtrans tidak valid atau tidak sesuai mode (Sandbox/Production).",
          }),
        };
      }
      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: true,
          environment: isProduction ? "Production" : "Sandbox",
          message: "Koneksi Midtrans berhasil!",
        }),
      };
    }

    if (action === "status") {
      const orderId = (body.orderId || qs.orderId || "").trim();
      if (!orderId) {
        return {
          statusCode: 400,
          headers: CORS_HEADERS,
          body: JSON.stringify({ ok: false, error: "orderId wajib diisi" }),
        };
      }

      const statusResp = await fetch(
        `${baseUrl}/v2/${encodeURIComponent(orderId)}/status`,
        {
          method: "GET",
          headers: {
            Accept: "application/json",
            Authorization: authHeader,
          },
        }
      );
      const data = await statusResp.json();
      const txStatus = (data.transaction_status || "").toLowerCase();
      const paid = txStatus === "settlement" || txStatus === "capture";
      const expired =
        txStatus === "expire" || txStatus === "cancel" || txStatus === "deny";

      return {
        statusCode: 200,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: true,
          orderId,
          paid,
          expired,
          transactionStatus: txStatus || "pending",
          settlementTime: data.settlement_time || null,
          rawStatusMessage: data.status_message || "",
        }),
      };
    }

    // Default action === "charge"
    const amount = Math.round(Number(body.amount || 0));
    if (!amount || amount < 1) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: false,
          error: "Nominal transaksi tidak valid",
        }),
      };
    }

    const orderId =
      (body.orderId || "").trim() ||
      `ATDRINK-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;
    const customerName = (body.customer || "Pelanggan At drink").trim();

    const chargePayload = {
      payment_type: "qris",
      transaction_details: {
        order_id: orderId,
        gross_amount: amount,
      },
      qris: {
        acquirer: "gopay",
      },
      customer_details: {
        first_name: customerName,
      },
    };

    const chargeResp = await fetch(`${baseUrl}/v2/charge`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: authHeader,
      },
      body: JSON.stringify(chargePayload),
    });

    const chargeData = await chargeResp.json();
    const statusCodeNum = Number(chargeData.status_code || chargeResp.status);

    if (statusCodeNum >= 400) {
      return {
        statusCode: 400,
        headers: CORS_HEADERS,
        body: JSON.stringify({
          ok: false,
          error:
            chargeData.status_message || "Gagal membuat QRIS Dinamis Midtrans",
          details: chargeData,
        }),
      };
    }

    const qrAction = Array.isArray(chargeData.actions)
      ? chargeData.actions.find((a) => a.name === "generate-qr-code")
      : null;

    return {
      statusCode: 200,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: true,
        orderId: chargeData.order_id || orderId,
        transactionId: chargeData.transaction_id || "",
        transactionStatus: chargeData.transaction_status || "pending",
        qrString: chargeData.qr_string || "",
        qrUrl: qrAction ? qrAction.url : "",
        expiryTime: chargeData.expiry_time || "",
        isProduction,
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: CORS_HEADERS,
      body: JSON.stringify({
        ok: false,
        error: err && err.message ? err.message : "Internal Server Error",
      }),
    };
  }
};
