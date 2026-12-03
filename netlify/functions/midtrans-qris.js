let cachedServerKey = process.env.MIDTRANS_SERVER_KEY || '';

exports.handler = async (event) => {
  const headers = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Content-Type': 'application/json',
  };

  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 200, headers, body: '' };
  }

  const qs = event.queryStringParameters || {};

  // Jika dibuka langsung tanpa parameter, tampilkan status aktif
  if (event.httpMethod === 'GET' && !qs.order_id && !qs.orderId && !qs.action) {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, message: 'At drink Midtrans QRIS Active' }),
    };
  }

  try {
    const body = event.body ? JSON.parse(event.body) : {};

    let serverKey = (
      body.serverKey ||
      body.server_key ||
      body.midtransServerKey ||
      body.midtrans_server_key ||
      body.key ||
      qs.serverKey ||
      qs.server_key ||
      cachedServerKey ||
      ''
    ).trim();

    if (!serverKey && event.headers && event.headers.authorization) {
      const auth = event.headers.authorization;
      if (auth.startsWith('Basic ')) {
        const decoded = Buffer.from(auth.slice(6), 'base64').toString('utf8');
        serverKey = decoded.replace(/:$/, '').trim();
      }
    }

    if (!serverKey) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ ok: false, message: 'Server Key Midtrans belum diisi.' }),
      };
    }

    cachedServerKey = serverKey;

    const rawMode = String(body.mode || body.midtransMode || qs.mode || '').toLowerCase();
    const isProd =
      !serverKey.startsWith('SB-Mid-') &&
      (rawMode === 'production' || rawMode === 'prod' || body.isProduction === true);
    const baseUrl = isProd ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';

    const authHeader = 'Basic ' + Buffer.from(serverKey + ':').toString('base64');
    const action = String(body.action || body.type || qs.action || '').toLowerCase();
    const grossAmount = Math.round(
      Number(body.grossAmount || body.gross_amount || body.amount || body.total || 0)
    );
    const orderId = (body.orderId || body.order_id || qs.orderId || qs.order_id || '').trim();

    // 1. Tes Koneksi
    const isTestRequest =
      action.includes('test') ||
      action.includes('ping') ||
      action.includes('conn') ||
      body.test === true ||
      (!grossAmount && !orderId);

    if (isTestRequest) {
      const testRes = await fetch(`${baseUrl}/v2/ATDRINK-CONN-TEST/status`, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: authHeader },
      });

      if (testRes.status === 401) {
        return {
          statusCode: 401,
          headers,
          body: JSON.stringify({ ok: false, message: 'Server Key ditolak Midtrans (401 Unauthorized).' }),
        };
      }

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          ok: true,
          status: 'ok',
          mode: isProd ? 'production' : 'sandbox',
          message: `Koneksi Midtrans (${isProd ? 'Production' : 'Sandbox'}) berhasil!`,
        }),
      };
    }

    // 2. Cek Status Pembayaran (GET maupun POST)
    if (event.httpMethod === 'GET' || action === 'status' || action === 'check' || (!grossAmount && orderId)) {
      const statusRes = await fetch(`${baseUrl}/v2/${encodeURIComponent(orderId)}/status`, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: authHeader },
      });
      const statusData = await statusRes.json();
      const txStatus = String(statusData.transaction_status || '').toLowerCase();
      const isPaid = txStatus === 'settlement' || txStatus === 'capture';

      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          ok: true,
          paid: isPaid,
          isPaid: isPaid,
          lunas: isPaid,
          ...statusData,
          orderId: statusData.order_id || orderId,
          transactionStatus: statusData.transaction_status,
        }),
      };
    }

    // 3. Buat Transaksi QRIS Dinamis Baru
    const finalOrderId = orderId || `ATDRINK-${Date.now()}`;
    const payload = {
      payment_type: 'qris',
      transaction_details: {
        order_id: finalOrderId,
        gross_amount: grossAmount,
      },
    };

    if (body.item_details || body.items) {
      payload.item_details = body.item_details || body.items;
    }

    const chargeRes = await fetch(`${baseUrl}/v2/charge`, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify(payload),
    });

    const data = await chargeRes.json();

    if (!chargeRes.ok || (data.status_code && !['200', '201'].includes(String(data.status_code)))) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({
          ok: false,
          message: data.status_message || 'Gagal membuat QRIS Midtrans',
          raw: data,
        }),
      };
    }

    const qrAction = Array.isArray(data.actions)
      ? data.actions.find((a) => a.name === 'generate-qr-code' || (a.url && a.url.includes('qr-code')))
      : null;

    const qrUrl = qrAction
      ? qrAction.url
      : data.transaction_id
      ? `${baseUrl}/v2/gopay/${data.transaction_id}/qr-code`
      : '';

    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({
        ok: true,
        ...data,
        orderId: data.order_id,
        transactionId: data.transaction_id,
        transactionStatus: data.transaction_status,
        qrString: data.qr_string,
        qr_url: qrUrl,
        qrUrl: qrUrl,
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers,
      body: JSON.stringify({ ok: false, message: err.message }),
    };
  }
};
