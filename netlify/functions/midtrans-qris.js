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

  if (event.httpMethod === 'GET') {
    return {
      statusCode: 200,
      headers,
      body: JSON.stringify({ ok: true, message: 'At drink Midtrans QRIS Active' }),
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const serverKey = (body.serverKey || body.server_key || process.env.MIDTRANS_SERVER_KEY || '').trim();
    const isProd = body.mode === 'production' || body.isProduction === true || body.is_production === true;
    const baseUrl = isProd ? 'https://api.midtrans.com' : 'https://api.sandbox.midtrans.com';
    const action = (body.action || 'create').toLowerCase();

    if (!serverKey) {
      return {
        statusCode: 400,
        headers,
        body: JSON.stringify({ ok: false, message: 'Server Key Midtrans belum diisi.' }),
      };
    }

    const authHeader = 'Basic ' + Buffer.from(serverKey + ':').toString('base64');

    // 1. Tes Koneksi Server Key
    if (action === 'test') {
      const testRes = await fetch(`${baseUrl}/v2/ATDRINK-CONN-TEST/status`, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: authHeader },
      });
      if (testRes.status === 401) {
        return {
          statusCode: 401,
          headers,
          body: JSON.stringify({ ok: false, message: 'Server Key tidak valid atau ditolak Midtrans.' }),
        };
      }
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({ ok: true, message: 'Koneksi Midtrans berhasil!' }),
      };
    }

    // 2. Cek Status Transaksi (Polling)
    if (action === 'status' || action === 'check') {
      const checkId = body.orderId || body.order_id;
      const statusRes = await fetch(`${baseUrl}/v2/${encodeURIComponent(checkId)}/status`, {
        method: 'GET',
        headers: { Accept: 'application/json', Authorization: authHeader },
      });
      const statusData = await statusRes.json();
      return {
        statusCode: 200,
        headers,
        body: JSON.stringify({
          ok: true,
          ...statusData,
          orderId: statusData.order_id,
          transactionStatus: statusData.transaction_status,
        }),
      };
    }

    // 3. Buat Transaksi QRIS Dinamis Baru
    const orderId = body.orderId || body.order_id || `ATDRINK-${Date.now()}`;
    const grossAmount = Math.round(Number(body.grossAmount || body.gross_amount || body.amount || 0));

    const payload = {
      payment_type: 'qris',
      transaction_details: {
        order_id: orderId,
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

    // Ambil URL gambar QR resmi dari properti actions Midtrans
    const qrAction = Array.isArray(data.actions)
      ? data.actions.find((a) => a.name === 'generate-qr-code' || (a.url && a.url.includes('qr-code')))
      : null;

    const qrUrl = qrAction
      ? qrAction.url
      : data.transaction_id
      ? `${baseUrl}/v2/qris/${data.transaction_id}/qr-code`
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
