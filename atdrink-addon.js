(function () {
  const POINTS_KEY = 'atdrink_member_points_v1';
  const CREDITED_KEY = 'atdrink_credited_orders_v1';
  let currentRedeem = 0;
  let panelOpen = false;
  let showMemberList = false;

  const style = document.createElement('style');
  style.id = 'atdrink-addon-styles';
  style.textContent = `
    html, body {
      overflow-x: hidden !important;
      max-width: 100vw !important;
      width: 100% !important;
      overscroll-behavior-x: none !important;
    }
    .atdrink-sticky-glass {
      background: rgba(28, 46, 36, 0.78) !important;
      backdrop-filter: blur(12px) saturate(140%) !important;
      -webkit-backdrop-filter: blur(12px) saturate(140%) !important;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08) !important;
      box-shadow: 0 8px 20px rgba(0, 0, 0, 0.16) !important;
      transition: background 0.25s ease, box-shadow 0.25s ease !important;
    }
    .atdrink-kiosk-grid-fix {
      display: grid !important;
      grid-template-columns: repeat(3, minmax(0, 1fr)) !important;
      gap: 8px !important;
      width: 100% !important;
      max-width: 100% !important;
      padding-left: 0 !important;
      padding-right: 0 !important;
    }
    .atdrink-kiosk-card-fix {
      min-width: 0 !important;
      width: 100% !important;
      max-width: 100% !important;
      padding: 10px 6px !important;
      overflow: hidden !important;
    }
    .atdrink-hide-static-btn { display: none !important; }
    #atdrink-static-qris-banner {
      position: fixed; bottom: 16px; left: 12px; right: 12px; z-index: 9998;
      background: #1c2e24; color: #fef3c7; border: 1px solid #eac54f;
      border-radius: 14px; padding: 12px 14px; font-size: 13px; font-weight: 700;
      text-align: center; box-shadow: 0 10px 25px rgba(0,0,0,0.35); display: none;
    }
    #atdrink-loyalty-dock {
      position: fixed; bottom: 14px; left: 12px; z-index: 9999;
      font-family: system-ui, -apple-system, sans-serif;
    }
    #atdrink-loyalty-toggle {
      background: #1e4d3b; color: #ffffff; border: 1.5px solid #eac54f;
      border-radius: 999px; padding: 10px 15px; font-size: 13px; font-weight: 800;
      box-shadow: 0 6px 18px rgba(0, 0, 0, 0.25); cursor: pointer;
      display: flex; align-items: center; gap: 6px;
    }
    #atdrink-loyalty-panel {
      width: min(340px, calc(100vw - 24px)); background: #ffffff; color: #1c2e24;
      border: 1.5px solid #1e4d3b; border-radius: 16px; padding: 14px;
      margin-bottom: 8px; box-shadow: 0 14px 32px rgba(0, 0, 0, 0.28); display: none;
    }
    #atdrink-loyalty-panel.open { display: block; }
    .adl-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 10px; }
    .adl-badge { background: #eef5f0; color: #1e4d3b; font-size: 11px; font-weight: 700; padding: 3px 8px; border-radius: 999px; border: 1px solid #cde0d3; }
    .adl-inputs { display: flex; gap: 6px; margin-bottom: 8px; }
    .adl-inputs input { width: 100%; min-width: 0; padding: 8px 10px; border-radius: 10px; border: 1px solid #cbd5ce; font-size: 13px; background: #f8faf8; color: #1c2e24; }
    .adl-grid { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; background: #f4f7f5; border-radius: 10px; padding: 8px; margin-bottom: 10px; text-align: center; }
    .adl-lbl { font-size: 10px; color: #5b6e62; font-weight: 600; }
    .adl-num { font-size: 13px; font-weight: 800; color: #1c2e24; }
    .adl-num.plus { color: #15803d; }
    .adl-btns { display: flex; gap: 6px; flex-wrap: wrap; }
    .adl-btns button { border: none; border-radius: 10px; padding: 8px 10px; font-size: 12px; font-weight: 700; cursor: pointer; }
    .adl-save { background: #1e4d3b; color: #fff; flex: 1; }
    .adl-redeem { background: #fef3c7; color: #92400e; border: 1px solid #fcd34d !important; }
    .adl-list-btn { background: #eef2ef; color: #1c2e24; }
    #adl-members-box { margin-top: 8px; padding-top: 8px; border-top: 1px dashed #cbd5ce; max-height: 140px; overflow-y: auto; font-size: 12px; }
  `;
  document.head.appendChild(style);

  function loadMembers() {
    try { return JSON.parse(localStorage.getItem(POINTS_KEY) || '{}'); } catch (e) { return {}; }
  }
  function saveMembers(m) { localStorage.setItem(POINTS_KEY, JSON.stringify(m)); }
  function normalizePhone(raw) {
    let d = String(raw || '').replace(/\D/g, '');
    if (d.startsWith('62')) d = '0' + d.slice(2);
    return d;
  }
  function calcPoints(rupiah) {
    return Math.floor(Math.max(0, Number(rupiah) || 0) / 1000) * 100;
  }
  function isCustomerMode() {
    const btns = Array.from(document.querySelectorAll('button'));
    const custBtn = btns.find((b) => b.textContent && b.textContent.includes('Layar Customer'));
    const kasirBtn = btns.find((b) => b.textContent && b.textContent.includes('Mode Kasir'));
    if (custBtn && kasirBtn) {
      const cBg = getComputedStyle(custBtn).backgroundColor;
      const kBg = getComputedStyle(kasirBtn).backgroundColor;
      if (cBg !== kBg) {
        const rgb = cBg.match(/\d+/g);
        if (rgb && Number(rgb[0]) < 80 && Number(rgb[1]) < 110) return true;
      }
    }
    return Boolean(document.body && document.body.innerText.includes('Segarkan Harimu Bersama At'));
  }
  function detectCartTotal() {
    const txt = (document.body && document.body.innerText) || '';
    const m = txt.match(/(?:Total(?:\s+Bayar|\s+Tagihan)?|Subtotal)\s*[:\n]?\s*Rp\.?\s*([\d.]+)/i);
    if (m && m[1]) {
      const val = Number(m[1].replace(/\./g, ''));
      if (val >= 1000) return val;
    }
    return 0;
  }

  const staticBanner = document.createElement('div');
  staticBanner.id = 'atdrink-static-qris-banner';
  staticBanner.textContent = 'Silakan scan QRIS & tunjukkan bukti pembayaran ke kasir untuk dikonfirmasi.';
  document.body.appendChild(staticBanner);

  const dock = document.createElement('div');
  dock.id = 'atdrink-loyalty-dock';
  dock.innerHTML = `
    <div id="atdrink-loyalty-panel">
      <div class="adl-head">
        <strong style="font-size:14px;">★ Poin Pelanggan</strong>
        <span class="adl-badge">Rp 1.000 = 100 Poin</span>
      </div>
      <div class="adl-inputs">
        <input id="adl-phone" type="tel" inputmode="numeric" placeholder="No. HP / WA (08...)" />
        <input id="adl-name" type="text" placeholder="Nama" style="max-width:36%;" />
      </div>
      <div class="adl-grid">
        <div><div class="adl-lbl">Saldo Lama</div><div class="adl-num" id="adl-old">0</div></div>
        <div><div class="adl-lbl">Order Ini</div><div class="adl-num plus" id="adl-earn">+0</div></div>
        <div><div class="adl-lbl">Saldo Akhir</div><div class="adl-num" id="adl-final">0</div></div>
      </div>
      <div class="adl-btns">
        <button type="button" class="adl-redeem" id="adl-redeem">Tukar 500</button>
        <button type="button" class="adl-save" id="adl-save">+ Simpan Poin</button>
        <button type="button" class="adl-list-btn" id="adl-list">Daftar</button>
      </div>
      <div id="adl-members-box" style="display:none;"></div>
    </div>
    <button type="button" id="atdrink-loyalty-toggle">★ Poin Pelanggan</button>
  `;
  document.body.appendChild(dock);

  function refreshUI() {
    const cust = isCustomerMode();
    dock.style.display = cust ? 'none' : 'block';

    const txt = document.body.innerText || '';
    const isDynamic = txt.includes('Menunggu pembayaran otomatis') || Boolean(document.getElementById('btn-copy-qr-sim-url'));
    const isQris = txt.includes('QRIS') && (txt.includes('Nominal') || txt.includes('Scan') || txt.includes('Pembayaran'));
    let hidAny = false;

    document.querySelectorAll('button').forEach((btn) => {
      if (btn.closest('#atdrink-loyalty-dock')) return;
      const t = (btn.textContent || '').trim().toLowerCase();
      const isContinue = ['lanjutkan', 'sudah bayar', 'konfirmasi bayar', 'konfirmasi pembayaran', 'selesai bayar'].some((k) => t.includes(k));
      if (isContinue && cust && isQris && !isDynamic) {
        btn.classList.add('atdrink-hide-static-btn');
        hidAny = true;
      } else {
        btn.classList.remove('atdrink-hide-static-btn');
      }
    });
    staticBanner.style.display = hidAny ? 'block' : 'none';

    const kioskTitle = Array.from(document.querySelectorAll('h1,h2,h3,div,p')).find(
      (el) => el.textContent && el.textContent.trim() === 'Pesan Mandiri Tanpa Antre Kasir!'
    );
    if (kioskTitle && kioskTitle.parentElement) {
      kioskTitle.parentElement.querySelectorAll('div').forEach((d) => {
        if (d.children.length === 3) {
          d.classList.add('atdrink-kiosk-grid-fix');
          Array.from(d.children).forEach((c) => c.classList.add('atdrink-kiosk-card-fix'));
        }
      });
    }

    if (!cust) {
      const phone = normalizePhone(document.getElementById('adl-phone').value);
      const members = loadMembers();
      const m = phone && members[phone] ? members[phone] : null;
      const nameEl = document.getElementById('adl-name');
      if (m && !nameEl.value && document.activeElement !== nameEl) nameEl.value = m.name || '';

      const oldPts = m ? Number(m.points || 0) : 0;
      if (currentRedeem > oldPts) currentRedeem = oldPts;
      const earnPts = calcPoints(detectCartTotal());
      const finalPts = Math.max(0, oldPts - currentRedeem + earnPts);

      document.getElementById('adl-old').textContent = oldPts.toLocaleString('id-ID');
      document.getElementById('adl-earn').textContent = '+' + earnPts.toLocaleString('id-ID');
      document.getElementById('adl-final').textContent = finalPts.toLocaleString('id-ID');

      const box = document.getElementById('adl-members-box');
      box.style.display = showMemberList ? 'block' : 'none';
      if (showMemberList) {
        const list = Object.values(members).sort((a, b) => (b.points || 0) - (a.points || 0));
        box.innerHTML = list.length
          ? list.slice(0, 15).map((x) => `<div style="display:flex;justify-content:space-between;padding:4px 0;border-bottom:1px solid #eef2ef;"><span><b>${x.name || 'Pelanggan'}</b> (${x.phone})</span><b style="color:#1e4d3b;">${Number(x.points || 0).toLocaleString('id-ID')} pts</b></div>`).join('')
          : '<div style="color:#6b7c71;text-align:center;">Belum ada data poin.</div>';
      }
    }
  }

  function savePoints(showAlert) {
    const phone = normalizePhone(document.getElementById('adl-phone').value);
    if (!phone || phone.length < 8) {
      if (showAlert) alert('Masukkan No. HP pelanggan minimal 8 digit.');
      return;
    }
    const earnPts = calcPoints(detectCartTotal());
    if (earnPts <= 0 && currentRedeem <= 0) {
      if (showAlert) alert('Belum ada transaksi (minimal Rp 1.000 = 100 poin).');
      return;
    }
    const members = loadMembers();
    const prev = members[phone] || { phone, name: '', points: 0 };
    const nextPts = Math.max(0, Number(prev.points || 0) - currentRedeem + earnPts);
    members[phone] = {
      phone,
      name: document.getElementById('adl-name').value.trim() || prev.name || 'Pelanggan',
      points: nextPts,
      updatedAt: new Date().toLocaleDateString('id-ID')
    };
    saveMembers(members);
    currentRedeem = 0;
    document.getElementById('adl-redeem').textContent = 'Tukar 500';
    refreshUI();
    if (showAlert) alert(`Poin tersimpan!\n${members[phone].name}: ${nextPts.toLocaleString('id-ID')} poin`);
  }

  document.getElementById('atdrink-loyalty-toggle').addEventListener('click', () => {
    panelOpen = !panelOpen;
    document.getElementById('atdrink-loyalty-panel').classList.toggle('open', panelOpen);
    refreshUI();
  });
  document.getElementById('adl-phone').addEventListener('input', () => { currentRedeem = 0; refreshUI(); });
  document.getElementById('adl-redeem').addEventListener('click', () => {
    const phone = normalizePhone(document.getElementById('adl-phone').value);
    const bal = phone && loadMembers()[phone] ? Number(loadMembers()[phone].points || 0) : 0;
    if (bal < 500) return alert('Saldo minimal 500 poin untuk ditukar.');
    currentRedeem = currentRedeem === 500 ? 0 : 500;
    document.getElementById('adl-redeem').textContent = currentRedeem > 0 ? 'Batal (-500)' : 'Tukar 500';
    refreshUI();
  });
  document.getElementById('adl-save').addEventListener('click', () => savePoints(true));
  document.getElementById('adl-list').addEventListener('click', () => { showMemberList = !showMemberList; refreshUI(); });

  document.addEventListener('click', (e) => {
    const btn = e.target && e.target.closest('button');
    if (!btn || btn.closest('#atdrink-loyalty-dock')) return;
    const txt = (btn.textContent || '').trim();
    if (['Lunas', 'Simulasi Bayar Sukses', 'Konfirmasi Pembayaran', 'Selesaikan'].some((k) => txt.includes(k))) {
      const phone = normalizePhone(document.getElementById('adl-phone').value);
      const totalRp = detectCartTotal();
      if (phone && totalRp >= 1000) {
        const sig = `${phone}-${totalRp}-${Math.floor(Date.now() / 15000)}`;
        let credited = [];
        try { credited = JSON.parse(localStorage.getItem(CREDITED_KEY) || '[]'); } catch (err) {}
        if (!credited.includes(sig)) {
          credited.push(sig);
          if (credited.length > 100) credited.shift();
          localStorage.setItem(CREDITED_KEY, JSON.stringify(credited));
          savePoints(false);
        }
      }
    }
  });

  window.addEventListener('scroll', () => {
    const scrolled = window.scrollY > 16;
    document.querySelectorAll('*').forEach((el) => {
      const st = getComputedStyle(el);
      if ((st.position === 'sticky' || st.position === 'fixed') && !el.closest('#atdrink-loyalty-dock')) {
        const t = el.textContent || '';
        if (t.includes('Semua') || t.includes('Mode Kasir') || t.includes('ROOM:')) {
          el.classList.toggle('atdrink-sticky-glass', scrolled);
        }
      }
    });
  }, { passive: true });

  setInterval(refreshUI, 1200);
})();
