/**
 * RMMS SAFE UPGRADE LAYER
 * Kompatibilitas API, pemeriksaan kesehatan database, dan normalisasi payload lama.
 * Tidak menghapus sheet, baris, atau kolom yang sudah ada.
 */
function _rmmsUpgradeGetSpreadsheet_() {
  if (typeof _rmmsGetSpreadsheet_ === 'function') {
    return _rmmsGetSpreadsheet_();
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) return active;
  var id = PropertiesService.getScriptProperties().getProperty('RMMS_SPREADSHEET_ID');
  if (!id) {
    throw new Error('ID database RMMS belum tersimpan. Buka Apps Script dari Spreadsheet RMMS, lalu jalankan setupDatabase() satu kali.');
  }
  return SpreadsheetApp.openById(id);
}

function _rmmsUpgradeToNumber_(val, fallback) {
  if (val === null || val === undefined || val === '') return fallback || 0;
  var n = Number(val);
  return isNaN(n) ? (fallback || 0) : n;
}

function _rmmsUpgradeTodayISO_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function _rmmsUpgradeError_(message) {
  if (typeof _rmmsErr_ === 'function') return _rmmsErr_(message);
  return { success: false, message: message || 'Terjadi kesalahan.', data: null };
}

function _rmmsNormalizeLegacyPurchase_(p) {
  p = p || {};
  var method = String(p.paymentMethod || p.payment_method || 'TUNAI').toUpperCase();
  var accountId = p.accountId || p.account_id || (method === 'TRANSFER' ? 'ACC-BANK-BRI' : 'ACC-KAS-TUNAI');
  var item = {
    product_id: p.productId || p.product_id,
    bruto_kg: _rmmsUpgradeToNumber_(p.bruto, p.bruto_kg || 0),
    tara_kg: _rmmsUpgradeToNumber_(p.tara, p.tara_kg || 0),
    moisture_percent: _rmmsUpgradeToNumber_(p.moisture, p.moisture_percent || 0),
    price_per_kg: _rmmsUpgradeToNumber_(p.pricePerKg, p.price_per_kg || 0),
    deduction_amount: _rmmsUpgradeToNumber_(p.qualityDeduction, p.deduction_amount || 0),
    grain_variety: p.grainVariety || p.grain_variety || ''
  };
  var out = {
    purchase_date: p.date || p.purchase_date || _rmmsUpgradeTodayISO_(),
    supplier_id: p.supplierId || p.supplier_id,
    warehouse_id: p.warehouseId || p.warehouse_id,
    transport_cost: _rmmsUpgradeToNumber_(p.transportCost, p.transport_cost || 0),
    unloading_cost: _rmmsUpgradeToNumber_(p.unloadingCost, p.unloading_cost || 0),
    payment_method: method,
    account_id: method === 'KREDIT' ? '' : accountId,
    paid_amount: _rmmsUpgradeToNumber_(p.paidAmount, p.paid_amount || 0),
    notes: p.note || p.notes || '',
    items: [item]
  };
  if (method === 'KREDIT') out.account_id = '';
  return out;
}

function rmmsHealthCheck() {
  try {
    var ss = _rmmsUpgradeGetSpreadsheet_();
    var schemas = (typeof RMMS_SHEET_SCHEMAS !== 'undefined' && RMMS_SHEET_SCHEMAS) ? RMMS_SHEET_SCHEMAS : {};
    var schemaNames = Object.keys(schemas);
    var report = [];
    var missing = [];
    schemaNames.forEach(function(name) {
      var expected = schemas[name] || [];
      var sh = ss.getSheetByName(name);
      if (!sh) {
        missing.push(name);
        report.push({ sheet: name, exists: false, rows: 0, columns: 0, missingHeaders: expected.slice() });
        return;
      }
      var actual = sh.getLastColumn() ? sh.getRange(1, 1, 1, sh.getLastColumn()).getDisplayValues()[0].map(String) : [];
      var missingHeaders = expected.filter(function(h) { return actual.indexOf(h) < 0; });
      report.push({ sheet: name, exists: true, rows: Math.max(0, sh.getLastRow() - 1), columns: sh.getLastColumn(), missingHeaders: missingHeaders });
      if (missingHeaders.length) missing.push(name + ' [kolom: ' + missingHeaders.join(', ') + ']');
    });
    return {
      success: true,
      message: 'Pemeriksaan kesehatan database selesai.',
      data: {
        spreadsheetId: ss.getId(),
        spreadsheetName: ss.getName(),
        timezone: ss.getSpreadsheetTimeZone(),
        expectedSheets: schemaNames.length,
        existingSheets: report.filter(function(x) { return x.exists; }).length,
        healthy: missing.length === 0,
        issues: missing,
        tables: report
      }
    };
  } catch (e) {
    return { success: false, message: 'Health check gagal: ' + e.message, data: null };
  }
}

/**
 * Upgrade skema aman: membuat tabel/kolom yang belum ada dengan mekanisme
 * idempotent bawaan, lalu memverifikasi hasil. Tidak menjalankan resetDemoData.
 */
function rmmsSafeUpgrade() {
  setupDatabase();
  return rmmsHealthCheck();
}

/**
 * Catatan arsitektur: implementasi tunggal rmmsGetUiState() dan
 * rmmsSaveUiState() berada di code.gs dan menggunakan sheet RMMS_UI_STATE.
 * Jangan mendefinisikan ulang kedua nama fungsi tersebut pada file lain.
 */
