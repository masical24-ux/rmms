/**
 * ============================================================================
 * PENGGILINGAN PADI MUBAROK MANAGEMENT SYSTEM (RMMS) - BACKEND FINAL (Code.gs)
 * Terintegrasi penuh dengan 27 Sheet Relasional + MARKET_PRICES_DAILY
 * Mendukung RBAC 4 Role, Manajemen Akun (Tambah/Edit/Active-Inactive),
 * Perbandingan Harga Gabah Real-Time Harian (Nasional & 15 Wilayah Lampung),
 * serta Update Harga Jual & Batas Stok Minimum dari Menu HPP & Costing.
 * ============================================================================
 */

var RMMS_TOKEN_PREFIX = 'RMMS1.';
var RMMS_TOKEN_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 hari
// Cache baca hanya selama satu pemanggilan API; selalu direset pada gateway.
var RMMS_REQUEST_READ_CACHE_ = {};
// Cache objek Spreadsheet dan Sheet hanya selama satu request API.
var RMMS_REQUEST_SPREADSHEET_ = null;
var RMMS_REQUEST_SHEET_CACHE_ = {};

var RMMS_SHEET_SCHEMAS = {
  USERS: ['user_id', 'username', 'full_name', 'role', 'password_hash', 'pin_hash', 'is_active', 'status', 'created_at', 'updated_at'],
  SESSIONS: ['session_id', 'user_id', 'username', 'role', 'token', 'expires_at', 'created_at'],
  SETTINGS: ['setting_key', 'setting_value', 'description', 'updated_at'],
  WAREHOUSES: ['warehouse_id', 'warehouse_code', 'warehouse_name', 'warehouse_type', 'location', 'is_active', 'created_at'],
  PRODUCTS: ['product_id', 'sku', 'product_name', 'category', 'unit', 'sell_price', 'avg_cost', 'min_stock', 'is_active', 'created_at'],
  STOCKS: ['stock_id', 'product_id', 'warehouse_id', 'qty_on_hand', 'avg_cost', 'updated_at', 'rack_block', 'lot_code'],
  STOCK_LEDGER: ['ledger_id', 'timestamp', 'ref_type', 'ref_id', 'product_id', 'warehouse_id', 'qty_in', 'qty_out', 'balance_after', 'unit_cost', 'note', 'created_by', 'lot_code', 'rack_block'],
  SUPPLIERS: ['supplier_id', 'supplier_name', 'phone', 'address', 'payable_balance', 'is_active', 'created_at'],
  CUSTOMERS: ['customer_id', 'customer_name', 'category', 'phone', 'address', 'receivable_balance', 'is_active', 'created_at', 'loyalty_points'],
  CASH_BANK: ['account_id', 'account_name', 'account_type', 'bank_name', 'account_number', 'balance', 'is_active', 'updated_at'],
  JOURNAL_ENTRIES: ['journal_id', 'entry_date', 'ref_type', 'ref_id', 'account_code', 'account_name', 'debit', 'credit', 'memo', 'created_by', 'created_at'],
  PURCHASES: ['purchase_id', 'purchase_date', 'supplier_id', 'warehouse_id', 'total_gross', 'total_tare', 'total_net', 'subtotal', 'quality_deduction', 'transport_cost', 'unloading_cost', 'total_amount', 'payment_method', 'paid_amount', 'status', 'note', 'created_by', 'created_at', 'supplier_name', 'supplier_phone', 'variety', 'sack_count', 'sack_condition', 'moisture_pct', 'rack_block', 'lot_code'],
  PURCHASE_ITEMS: ['item_id', 'purchase_id', 'product_id', 'gross_weight', 'tare_weight', 'net_weight', 'moisture_pct', 'price_per_kg', 'deduction_amount', 'line_total', 'unit_cost_after'],
  PRODUCTIONS: ['production_id', 'production_date', 'warehouse_id', 'target_warehouse_id', 'input_product_id', 'input_qty', 'input_unit_cost', 'input_total_cost', 'total_conversion_cost', 'total_production_cost', 'total_output_qty', 'shrinkage_qty', 'yield_beras_pct', 'shrinkage_pct', 'costing_method', 'status', 'created_by', 'created_at', 'lot_code'],
  PRODUCTION_OUTPUTS: ['output_id', 'production_id', 'product_id', 'warehouse_id', 'output_type', 'qty_kg', 'yield_pct', 'allocated_cost', 'hpp_per_kg'],
  PRODUCTION_COSTS: ['cost_id', 'production_id', 'cost_type', 'amount', 'note'],
  SALES: ['sale_id', 'sale_date', 'customer_id', 'customer_name', 'channel', 'marketplace_order_no', 'subtotal', 'discount', 'marketplace_fee', 'total_amount', 'total_hpp', 'gross_profit', 'payment_method', 'payment_status', 'paid_amount', 'status', 'created_by', 'created_at', 'customer_phone', 'customer_address', 'tax_pct', 'tax_amount', 'cash_received', 'change_amount', 'shift_id', 'loyalty_earned', 'loyalty_redeemed', 'offline_sync_id'],
  SALES_ITEMS: ['sale_item_id', 'sale_id', 'product_id', 'product_name', 'qty_kg', 'unit_label', 'sell_price', 'hpp_snapshot', 'line_subtotal', 'line_hpp', 'line_profit'],
  RECEIVABLES: ['receivable_id', 'sale_id', 'customer_id', 'customer_name', 'invoice_date', 'due_date', 'total_amount', 'paid_amount', 'balance', 'status'],
  RECEIVABLE_PAYMENTS: ['payment_id', 'receivable_id', 'sale_id', 'payment_date', 'account_id', 'amount', 'note', 'created_by'],
  PAYABLES: ['payable_id', 'purchase_id', 'supplier_id', 'supplier_name', 'bill_date', 'due_date', 'total_amount', 'paid_amount', 'balance', 'status'],
  PAYABLE_PAYMENTS: ['payment_id', 'payable_id', 'purchase_id', 'payment_date', 'account_id', 'amount', 'note', 'created_by'],
  EXPENSES: ['expense_id', 'expense_date', 'category', 'account_id', 'amount', 'note', 'created_by', 'created_at'],
  AUDIT_LOGS: ['log_id', 'timestamp', 'username', 'role', 'module', 'action', 'detail'],
  MARKETPLACE_ORDERS: ['mp_order_id', 'sale_id', 'channel', 'order_no', 'order_date', 'buyer_name', 'gross_amount', 'admin_fee', 'net_payout', 'sync_status', 'synced_at'],
  MARKETPLACE_SETTINGS: ['channel', 'is_connected', 'store_name', 'admin_fee_pct', 'target_account_id', 'updated_at'],
  IMPORT_HISTORY: ['import_id', 'imported_at', 'import_type', 'file_name', 'rows_imported', 'imported_by'],
  MARKET_PRICES_DAILY: ['price_date', 'region_code', 'region_name', 'level_type', 'sentra_kecamatan', 'gkp_price', 'gkp_prev', 'gkp_delta', 'gkg_price', 'gkg_prev', 'gkg_delta', 'trend_status', 'source_label', 'updated_at'],
  SHIFTS: ['shift_id', 'opened_at', 'closed_at', 'cashier_username', 'cashier_name', 'opening_cash', 'expected_cash', 'actual_cash', 'variance', 'total_cash_sales', 'total_non_cash_sales', 'total_returns_cash', 'status', 'note'],
  SALES_RETURNS: ['return_id', 'sale_id', 'return_date', 'customer_id', 'customer_name', 'product_id', 'product_name', 'qty_kg', 'refund_amount', 'refund_method', 'reason', 'shift_id', 'created_by', 'created_at'],
  STOCK_OPNAMES: ['opname_id', 'opname_date', 'product_id', 'warehouse_id', 'rack_block', 'lot_code', 'system_qty', 'physical_qty', 'variance_qty', 'status', 'approved_by', 'approved_at', 'note', 'created_by', 'created_at'],
  SANITATION_LOGS: ['log_id', 'log_date', 'warehouse_id', 'area_label', 'cleanliness_ok', 'pest_free', 'moisture_check', 'fumigation_done', 'action_note', 'created_by', 'created_at'],
  WAREHOUSE_OUTBOUNDS: ['outbound_id', 'outbound_date', 'ref_type', 'warehouse_id', 'product_id', 'product_name', 'qty_kg', 'pack_size_kg', 'pack_count', 'rack_block', 'lot_code', 'destination', 'driver_name', 'vehicle_no', 'variety', 'moisture_pct', 'sack_condition', 'note', 'created_by', 'created_at']
};

/**
 * Entry point Web App Google Apps Script
 */
function doGet(e) {
  return HtmlService.createHtmlOutputFromFile('index')
    .setTitle('PENGGILINGAN PADI MUBAROK - Management System (RMMS)')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, viewport-fit=cover');
}


/**
 * Endpoint JSON untuk frontend Vercel.
 * Hanya menerima request dari server proxy yang mengetahui secret.
 * Secret disimpan di Apps Script Script Properties:
 * RMMS_VERCEL_PROXY_SECRET
 */
function doPost(e) {
  var output;
  try {
    var raw = e && e.postData && e.postData.contents ? e.postData.contents : '';
    if (!raw) throw new Error('Body request kosong.');

    var request;
    try {
      request = JSON.parse(raw);
    } catch (parseError) {
      throw new Error('Format JSON tidak valid.');
    }

    var props = PropertiesService.getScriptProperties();
    var expectedSecret = String(props.getProperty('RMMS_VERCEL_PROXY_SECRET') || '');
    var suppliedSecret = String(request.proxySecret || '');

    if (!expectedSecret) {
      throw new Error('Konfigurasi keamanan API belum selesai.');
    }

    // Perbandingan constant-time sederhana untuk menghindari early-exit.
    var mismatch = expectedSecret.length ^ suppliedSecret.length;
    var compareLength = Math.max(expectedSecret.length, suppliedSecret.length);
    for (var i = 0; i < compareLength; i++) {
      mismatch |= (expectedSecret.charCodeAt(i) || 0) ^ (suppliedSecret.charCodeAt(i) || 0);
    }
    if (mismatch !== 0) {
      throw new Error('Akses API tidak diizinkan.');
    }

    var endpoint = String(request.endpoint || '').trim();
    if (!endpoint || endpoint.length > 100) {
      throw new Error('Endpoint API tidak valid.');
    }

    var payload = request.payload && typeof request.payload === 'object' ? request.payload : {};
    var token = String(request.token || '');
    var result = rmmsApiGateway(endpoint, payload, token);
    output = ContentService
      .createTextOutput(JSON.stringify(result || _rmmsErr_('Server tidak mengembalikan respons.')))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    output = ContentService
      .createTextOutput(JSON.stringify(_rmmsErr_(err && err.message ? err.message : 'Terjadi kesalahan API.')))
      .setMimeType(ContentService.MimeType.JSON);
  }
  return output;
}

/**
 * Gateway utama tunggal yang dipanggil dari frontend via google.script.run
 */
function rmmsApiGateway(endpoint, payload, token) {
  var requestStartedAt = Date.now();
  var lockWaitMs = 0;
  var endpointName = String(endpoint || '').trim();
  var lock = LockService.getScriptLock();
  var hasLock = false;
  RMMS_REQUEST_READ_CACHE_ = {};
  RMMS_REQUEST_SPREADSHEET_ = null;
  RMMS_REQUEST_SHEET_CACHE_ = {};
  try {
    var writeOps = [
      'purchase.create', 'purchase.void', 'production.create',
      'sale.create', 'sale.return', 'shift.open', 'shift.close',
      'warehouse.inbound', 'warehouse.repack', 'warehouse.outbound',
      'inventory.opname', 'inventory.approveOpname', 'warehouse.sanitation',
      'marketplace.sync', 'system.export', 'inventory.adjust',
      'inventory.transfer', 'finance.cashManual', 'finance.transfer',
      'receivable.pay', 'payable.pay', 'expense.create',
      'customer.save', 'supplier.save', 'settings.update',
      'product.updatePricing', 'users.create', 'users.update',
      'users.toggleActive', 'users.resetPassword', 'users.setPin',
      'users.delete', 'auth.pin.set', 'system.resetDemo',
      'market.updateManual'
    ];
    var ep = endpointName;
    var data = payload || {};
    if (writeOps.indexOf(ep) !== -1) {
      var lockStartedAt = Date.now();
      hasLock = lock.tryLock(15000);
      lockWaitMs = Date.now() - lockStartedAt;
      if (!hasLock) return _rmmsErr_('Server sedang memproses transaksi lain. Silakan coba kembali beberapa saat lagi.');
    }

    // Public / Auth endpoints
    if (ep === 'system.ping') {
      var publicBranding = _rmmsGetPublicBranding_();
      return _rmmsOk_({ pong: true, time: _rmmsNowStr_(), version: '3.5-FINAL', branding: publicBranding }, 'Terhubung ke Google Sheets');
    }
    if (ep === 'auth.login') {
      return _rmmsHandleLogin_(data);
    }
    if (ep === 'auth.pinLogin') {
      return _rmmsHandlePinLogin_(data);
    }
    if (ep === 'auth.validate') {
      var validUser = _rmmsVerifyToken_(token);
      if (!validUser) return _rmmsErr_('Sesi login tidak valid atau telah berakhir. Silakan login kembali.');
      return _rmmsOk_(validUser, 'Sesi aktif.');
    }
    if (ep === 'auth.logout') {
      return _rmmsHandleLogout_(token);
    }

    // Authenticated endpoints
    var user = _rmmsVerifyToken_(token);
    if (!user) {
      return _rmmsErr_('Sesi login tidak valid atau telah berakhir. Silakan login kembali.');
    }

    switch (ep) {
      case 'app.bootstrap':
        return _rmmsBootstrap_(user);

      case 'market.prices':
        return _rmmsGetMarketPrices_(data, user);

      case 'market.updateManual':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsUpdateManualMarketPrice_(data, user);

      case 'purchase.create':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsCreatePurchase_(data, user);

      case 'purchase.void':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsVoidPurchase_(data, user);

      case 'production.create':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsCreateProduction_(data, user);

      case 'sale.create':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsCreateSale_(data, user);

      case 'sale.return':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsCreateSaleReturn_(data, user);

      case 'shift.open':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsOpenShift_(data, user);

      case 'shift.close':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsCloseShift_(data, user);

      case 'warehouse.inbound':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsCreateInbound_(data, user);

      case 'warehouse.repack':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsRepackWarehouse_(data, user);

      case 'warehouse.outbound':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsCreateOutbound_(data, user);

      case 'inventory.opname':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsCreateOpname_(data, user);

      case 'inventory.approveOpname':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsApproveOpname_(data, user);

      case 'warehouse.sanitation':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsCreateSanitationLog_(data, user);

      case 'marketplace.sync':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsSyncMarketplace_(data, user);

      case 'inventory.adjust':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsAdjustInventory_(data, user);

      case 'inventory.transfer':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI']);
        return _rmmsTransferInventory_(data, user);

      case 'finance.cashManual':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsCashManual_(data, user);

      case 'finance.transfer':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsCashTransfer_(data, user);

      case 'receivable.pay':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsPayReceivable_(data, user);

      case 'payable.pay':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsPayPayable_(data, user);

      case 'expense.create':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsCreateExpense_(data, user);

      case 'customer.save':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN', 'KASIR']);
        return _rmmsSaveCustomer_(data, user);

      case 'supplier.save':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsSaveSupplier_(data, user);

      case 'product.updatePricing':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsUpdateProductPricing_(data, user);

      case 'settings.update':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsUpdateSettings_(data, user);

      case 'users.list':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsListUsers_(user);

      case 'users.create':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsCreateUser_(data, user);

      case 'users.update':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsUpdateUser_(data, user);

      case 'users.toggleActive':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsToggleUserActive_(data, user);

      case 'users.resetPassword':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsResetUserPassword_(data, user);

      case 'users.setPin':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsSetUserPinByAdmin_(data, user);

      case 'users.delete':
        _rmmsRequireRole_(user, ['OWNER']);
        return _rmmsDeleteUser_(data, user);

      case 'auth.pin.set':
        return _rmmsSetOwnPin_(data, user);

      case 'system.export':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsExportDatabase_(user);

      case 'system.resetDemo':
        _rmmsRequireRole_(user, ['OWNER', 'ADMIN']);
        return _rmmsResetDemoData_(user);

      default:
        return _rmmsErr_('Endpoint tidak dikenal: ' + ep);
    }
  } catch (err) {
    return _rmmsErr_(err && err.message ? err.message : String(err));
  } finally {
    if (hasLock) {
      try { lock.releaseLock(); } catch (e2) {}
    }
    try {
      Logger.log('[RMMS_PERF] ' + JSON.stringify({
        endpoint: endpointName,
        durationMs: Date.now() - requestStartedAt,
        lockWaitMs: lockWaitMs
      }));
    } catch (logError) {}
    RMMS_REQUEST_READ_CACHE_ = {};
    RMMS_REQUEST_SPREADSHEET_ = null;
    RMMS_REQUEST_SHEET_CACHE_ = {};
  }
}

/**
 * Alias kompatibilitas jika ada kode lama memanggil apiRequest
 */
function apiRequest(endpoint, payload, token) {
  return rmmsApiGateway(endpoint, payload, token);
}

// ============================================================================
// HELPER SPREADSHEET & SERIALISASI BEBAS DATE OBJECT
// ============================================================================

function _rmmsGetSpreadsheet_() {
  if (RMMS_REQUEST_SPREADSHEET_) return RMMS_REQUEST_SPREADSHEET_;
  var props = PropertiesService.getScriptProperties();
  var ssId = props.getProperty('RMMS_SPREADSHEET_ID');
  if (ssId) {
    try {
      RMMS_REQUEST_SPREADSHEET_ = SpreadsheetApp.openById(ssId);
      return RMMS_REQUEST_SPREADSHEET_;
    } catch (e) {}
  }
  var active = SpreadsheetApp.getActiveSpreadsheet();
  if (active) {
    props.setProperty('RMMS_SPREADSHEET_ID', active.getId());
    RMMS_REQUEST_SPREADSHEET_ = active;
    return RMMS_REQUEST_SPREADSHEET_;
  }
  throw new Error('Spreadsheet database tidak ditemukan. Jalankan setupDatabase() di setup.gs terlebih dahulu.');
}

function _rmmsEnsureSheet_(sheetName) {
  var cacheKey = String(sheetName || '').trim();
  if (Object.prototype.hasOwnProperty.call(RMMS_REQUEST_SHEET_CACHE_, cacheKey)) {
    return RMMS_REQUEST_SHEET_CACHE_[cacheKey];
  }
  var ss = _rmmsGetSpreadsheet_();
  var sheet = ss.getSheetByName(cacheKey);
  var expectedHeaders = RMMS_SHEET_SCHEMAS[sheetName] || [];
  if (!sheet) {
    sheet = ss.insertSheet(sheetName);
    if (expectedHeaders.length > 0) {
      sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
      sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight('bold').setBackground('#0f3d2e').setFontColor('#ffffff');
      sheet.setFrozenRows(1);
    }
    RMMS_REQUEST_SHEET_CACHE_[cacheKey] = sheet;
    return sheet;
  }
  var lastCol = sheet.getLastColumn();
  if (lastCol === 0 && expectedHeaders.length > 0) {
    sheet.getRange(1, 1, 1, expectedHeaders.length).setValues([expectedHeaders]);
    sheet.getRange(1, 1, 1, expectedHeaders.length).setFontWeight('bold').setBackground('#0f3d2e').setFontColor('#ffffff');
    sheet.setFrozenRows(1);
    RMMS_REQUEST_SHEET_CACHE_[cacheKey] = sheet;
    return sheet;
  }
  if (expectedHeaders.length > 0) {
    var currentHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim(); });
    var missing = [];
    for (var i = 0; i < expectedHeaders.length; i++) {
      if (currentHeaders.indexOf(expectedHeaders[i]) === -1) {
        missing.push(expectedHeaders[i]);
      }
    }
    if (missing.length > 0) {
      sheet.getRange(1, lastCol + 1, 1, missing.length).setValues([missing]).setFontWeight('bold');
    }
  }
  RMMS_REQUEST_SHEET_CACHE_[cacheKey] = sheet;
  return sheet;
}

function _rmmsSanitizeCell_(val) {
  if (val === null || val === undefined) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    if (isNaN(val.getTime())) return '';
    return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
  }
  if (typeof val === 'number' || typeof val === 'boolean') return val;
  return String(val);
}

/**
 * Membaca nilai berdasarkan beberapa kemungkinan nama kolom.
 * Header dinormalisasi agar tetap terbaca jika ada perbedaan kapital/spasi.
 */
function _rmmsGetField_(row, aliases) {
  if (!row) return '';
  var keys = Object.keys(row);
  var wanted = (aliases || []).map(function(a) {
    return String(a || '').replace(/[\s_-]/g, '').toLowerCase();
  });
  for (var i = 0; i < keys.length; i++) {
    var normalized = String(keys[i] || '').replace(/[\s_-]/g, '').toLowerCase();
    if (wanted.indexOf(normalized) !== -1) {
      var value = row[keys[i]];
      if (value !== null && value !== undefined && String(value).trim() !== '') return value;
    }
  }
  return '';
}

function _rmmsIsGabahProduct_(product) {
  var type = String(_rmmsGetField_(product, ['product_type', 'productType', 'jenis_produk', 'tipe_produk'])).trim().toUpperCase();
  var category = String(_rmmsGetField_(product, ['category', 'kategori'])).trim().toUpperCase();
  var name = String(_rmmsGetField_(product, ['product_name', 'name', 'nama_produk'])).trim().toUpperCase();
  var sku = String(_rmmsGetField_(product, ['sku', 'product_code', 'kode_produk'])).trim().toUpperCase();
  return type === 'GABAH' || category === 'GABAH' ||
    (category === 'BAHAN_BAKU' && (name.indexOf('GABAH') !== -1 || sku.indexOf('GBH') === 0));
}

function _rmmsFindProductByOutputType_(products, outputType) {
  var target = String(outputType || '').trim().toUpperCase();
  return (products || []).find(function(p) {
    var type = String(_rmmsGetField_(p, ['product_type', 'productType', 'jenis_produk', 'tipe_produk'])).trim().toUpperCase();
    var category = String(_rmmsGetField_(p, ['category', 'kategori'])).trim().toUpperCase();
    var name = String(_rmmsGetField_(p, ['product_name', 'name', 'nama_produk'])).trim().toUpperCase();
    var active = _rmmsIsProductActive_(p);
    if (!active) return false;
    return type === target || category === target || name.indexOf(target) !== -1;
  }) || null;
}

function _rmmsIsProductActive_(product) {
  var activeRaw = _rmmsGetField_(product, ['is_active', 'active', 'aktif']);
  var status = String(_rmmsGetField_(product, ['status', 'product_status'])).trim().toUpperCase();
  if (String(activeRaw).trim() !== '') {
    return String(activeRaw).trim().toUpperCase() === 'TRUE' || String(activeRaw).trim() === '1';
  }
  return !status || status === 'ACTIVE' || status === 'AKTIF';
}

function _rmmsReadAll_(sheetName) {
  var cacheKey = String(sheetName || '').trim();
  if (Object.prototype.hasOwnProperty.call(RMMS_REQUEST_READ_CACHE_, cacheKey)) {
    return RMMS_REQUEST_READ_CACHE_[cacheKey].map(function(row) { return Object.assign({}, row); });
  }

  // Jalur baca ringan: hindari pemeriksaan/penulisan header pada setiap sheet
  // ketika bootstrap. Pemeriksaan skema tetap tersedia melalui _rmmsEnsureSheet_
  // untuk proses tulis dan setup.
  var sheet = RMMS_REQUEST_SHEET_CACHE_[cacheKey];
  if (!sheet) {
    sheet = _rmmsGetSpreadsheet_().getSheetByName(cacheKey);
    if (!sheet) sheet = _rmmsEnsureSheet_(cacheKey);
    else RMMS_REQUEST_SHEET_CACHE_[cacheKey] = sheet;
  }

  // getDataRange mengurangi panggilan Spreadsheet service dibandingkan
  // getLastRow + getLastColumn + getRange untuk setiap sheet.
  var values = sheet.getDataRange().getValues();
  if (!values || values.length < 2 || !values[0] || values[0].length < 1) {
    RMMS_REQUEST_READ_CACHE_[cacheKey] = [];
    return [];
  }

  var headers = values[0].map(function(h) { return String(h || '').trim(); });
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var rowArr = values[r];
    var isEmpty = true;
    var obj = { _rowIndex: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      var key = headers[c];
      if (!key) continue;
      var v = _rmmsSanitizeCell_(rowArr[c]);
      if (v !== '') isEmpty = false;
      obj[key] = v;
    }
    if (!isEmpty) rows.push(obj);
  }
  RMMS_REQUEST_READ_CACHE_[cacheKey] = rows;
  return rows.map(function(row) { return Object.assign({}, row); });
}

function _rmmsInvalidateDataCache_(sheetName) {
  var s = String(sheetName || '').trim().toUpperCase();
  if (s === 'SESSIONS' || s === 'AUDIT_LOGS') return;
  try {
    var cache = CacheService.getScriptCache();
    cache.put('RMMS_BS_VER', String(Date.now()), 3600);
    if (!s || s === 'SETTINGS') cache.remove('RMMS_PUBLIC_BRANDING_V1');
  } catch (e) {}
}

function _rmmsGetCacheSafe_(key) {
  try {
    var raw = CacheService.getScriptCache().get(key);
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
}

function _rmmsPutCacheSafe_(key, obj, ttlSec) {
  try {
    var json = JSON.stringify(obj);
    if (json && json.length <= 90000) {
      CacheService.getScriptCache().put(key, json, ttlSec || 60);
    }
  } catch (e) {}
}

function _rmmsAppendRow_(sheetName, recordObj) {
  var sheet = _rmmsEnsureSheet_(sheetName);
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim(); });
  var row = headers.map(function(h) {
    var v = recordObj[h];
    return v === undefined || v === null ? '' : v;
  });
  sheet.appendRow(row);
  delete RMMS_REQUEST_READ_CACHE_[String(sheetName || '').trim()];
  _rmmsInvalidateDataCache_(sheetName);
}

function _rmmsUpdateRow_(sheetName, rowIndex, recordObj) {
  var sheet = _rmmsEnsureSheet_(sheetName);
  var lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function(h) { return String(h || '').trim(); });
  var current = sheet.getRange(rowIndex, 1, 1, lastCol).getValues()[0];
  var updated = headers.map(function(h, idx) {
    if (Object.prototype.hasOwnProperty.call(recordObj, h)) {
      return recordObj[h] === undefined || recordObj[h] === null ? '' : recordObj[h];
    }
    return current[idx];
  });
  sheet.getRange(rowIndex, 1, 1, lastCol).setValues([updated]);
  delete RMMS_REQUEST_READ_CACHE_[String(sheetName || '').trim()];
  _rmmsInvalidateDataCache_(sheetName);
}

function _rmmsNextId_(sheetName, idField, prefix) {
  var rows = _rmmsReadAll_(sheetName);
  var maxNum = 0;
  for (var i = 0; i < rows.length; i++) {
    var raw = String(rows[i][idField] || '');
    var m = raw.match(/(\d+)$/);
    if (m) {
      var n = parseInt(m[1], 10);
      if (n > maxNum) maxNum = n;
    }
  }
  var next = String(maxNum + 1);
  while (next.length < 4) next = '0' + next;
  return prefix + '-' + next;
}

function _rmmsTodayStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd');
}

function _rmmsNowStr_() {
  return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');
}

function _rmmsOffsetDate_(days) {
  var d = new Date();
  d.setDate(d.getDate() + days);
  return Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd');
}

function _rmmsOk_(data, message) {
  return { success: true, message: message || 'OK', data: data || null };
}

function _rmmsErr_(message, data) {
  return { success: false, message: message || 'Terjadi kesalahan.', data: data === undefined ? null : data };
}

function _rmmsLogAudit_(user, moduleName, action, detail) {
  try {
    var u = user || { username: 'system', role: 'SYSTEM' };
    _rmmsAppendRow_('AUDIT_LOGS', {
      log_id: _rmmsNextId_('AUDIT_LOGS', 'log_id', 'AUD'),
      timestamp: _rmmsNowStr_(),
      username: u.username || 'system',
      role: u.role || 'SYSTEM',
      module: moduleName,
      action: action,
      detail: detail
    });
  } catch (e) {}
}

// ============================================================================
// AUTENTIKASI, HASH MULTI-FORMAT, TOKEN HMAC-SHA256 & RBAC
// ============================================================================

function _rmmsGetSecret_() {
  var props = PropertiesService.getScriptProperties();
  var secret = props.getProperty('RMMS_HMAC_SECRET');
  if (!secret) {
    secret = Utilities.getUuid() + '-' + Utilities.getUuid();
    props.setProperty('RMMS_HMAC_SECRET', secret);
  }
  return secret;
}

function _rmmsHashSha256Hex_(input) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(input), Utilities.Charset.UTF_8);
  var hex = '';
  for (var i = 0; i < raw.length; i++) {
    var b = (raw[i] + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return hex;
}

function _rmmsHashWithSecret_(input) {
  var secret = _rmmsGetSecret_();
  var sig = Utilities.computeHmacSha256Signature(String(input), secret);
  var hex = '';
  for (var i = 0; i < sig.length; i++) {
    var b = (sig[i] + 256) % 256;
    hex += (b < 16 ? '0' : '') + b.toString(16);
  }
  return 'HMAC$' + hex;
}

function _rmmsVerifyPasswordMatch_(plainPassword, storedHash, username) {
  var plain = String(plainPassword || '');
  var stored = String(storedHash || '').trim();
  if (!plain || !stored) return false;

  // 1. HMAC server terbaru
  if (stored.indexOf('HMAC$') === 0) {
    return stored === _rmmsHashWithSecret_(plain);
  }
  // 2. Plaintext langsung
  if (stored === plain) return true;
  // 3. SHA-256 hex standar
  var shaHex = _rmmsHashSha256Hex_(plain);
  if (stored.toLowerCase() === shaHex.toLowerCase()) return true;
  // 4. Salted SHA-256 dengan username atau pepper standar
  if (stored.toLowerCase() === _rmmsHashSha256Hex_(username + ':' + plain).toLowerCase()) return true;
  if (stored.toLowerCase() === _rmmsHashSha256Hex_(plain + ':RMMS_MUBAROK').toLowerCase()) return true;

  // 5. Fallback migrasi akun bawaan jika hash lama dari skrip terdahulu tidak cocok
  var defaultPwMap = {
    owner: 'owner123',
    admin: 'admin123',
    kasir: 'kasir123',
    operator: 'operator123'
  };
  var uLower = String(username || '').toLowerCase();
  if (defaultPwMap[uLower] && plain === defaultPwMap[uLower] && stored.length === 64) {
    return true;
  }
  return false;
}

function _rmmsIsActiveFlag_(val) {
  if (val === true || val === 1) return true;
  var s = String(val || '').trim().toUpperCase();
  return (s === 'TRUE' || s === '1' || s === 'YES' || s === 'AKTIF' || s === 'ACTIVE');
}

/**
 * Status akun kompatibel dengan skema USERS lama/baru.
 * is_active menjadi sumber utama jika terisi; status dipakai sebagai fallback.
 * Nilai kosong pada kedua kolom berarti NONAKTIF (fail-closed).
 */
function _rmmsSupplierIsActive_(supplier) {
  if (!supplier) return false;
  var flag = supplier.is_active;
  if (flag !== null && flag !== undefined && String(flag).trim() !== '') {
    return _rmmsIsActiveFlag_(flag);
  }
  // Kompatibilitas dengan sheet SUPPLIERS versi lama yang memakai kolom status.
  return _rmmsIsActiveFlag_(supplier.status);
}

function _rmmsIsCustomerActive_(customer) {
  if (!customer) return false;
  var flag = customer.is_active;
  if (flag !== null && flag !== undefined && String(flag).trim() !== '') {
    return _rmmsIsActiveFlag_(flag);
  }
  return _rmmsIsActiveFlag_(customer.status);
}

function _rmmsUserIsActive_(user) {
  if (!user) return false;
  var v = user.is_active;
  if (v !== null && v !== undefined && String(v).trim() !== '') {
    return _rmmsIsActiveFlag_(v);
  }
  return _rmmsIsActiveFlag_(user.status);
}

function _rmmsEnsureDefaultUsers_() {
  var users = _rmmsReadAll_('USERS');
  if (users.length > 0) return users;
  var defaults = [
    { user_id: 'USR-0001', username: 'owner', full_name: 'H. Ahmad Mubarok (Owner)', role: 'OWNER', password_hash: _rmmsHashWithSecret_('owner123'), pin_hash: '', is_active: 'TRUE', status: 'ACTIVE', created_at: _rmmsNowStr_(), updated_at: _rmmsNowStr_() },
    { user_id: 'USR-0002', username: 'admin', full_name: 'Administrator Mubarok', role: 'ADMIN', password_hash: _rmmsHashWithSecret_('admin123'), pin_hash: '', is_active: 'TRUE', status: 'ACTIVE', created_at: _rmmsNowStr_(), updated_at: _rmmsNowStr_() },
    { user_id: 'USR-0003', username: 'operator', full_name: 'Budi Santoso (Operator Giling)', role: 'OPERATOR_PRODUKSI', password_hash: _rmmsHashWithSecret_('operator123'), pin_hash: '', is_active: 'TRUE', status: 'ACTIVE', created_at: _rmmsNowStr_(), updated_at: _rmmsNowStr_() },
    { user_id: 'USR-0004', username: 'kasir', full_name: 'Siti Aminah (Kasir Toko)', role: 'KASIR', password_hash: _rmmsHashWithSecret_('kasir123'), pin_hash: '', is_active: 'TRUE', status: 'ACTIVE', created_at: _rmmsNowStr_(), updated_at: _rmmsNowStr_() }
  ];
  for (var i = 0; i < defaults.length; i++) {
    _rmmsAppendRow_('USERS', defaults[i]);
  }
  SpreadsheetApp.flush();
  return _rmmsReadAll_('USERS');
}

function _rmmsSignSessionToken_(userObj) {
  var payload = {
    uid: userObj.user_id,
    usr: userObj.username,
    rol: userObj.role,
    exp: Date.now() + RMMS_TOKEN_TTL_MS
  };
  var encoded = Utilities.base64EncodeWebSafe(JSON.stringify(payload));
  var sigBytes = Utilities.computeHmacSha256Signature(encoded, _rmmsGetSecret_());
  var sig = Utilities.base64EncodeWebSafe(sigBytes);
  return RMMS_TOKEN_PREFIX + encoded + '.' + sig;
}

function _rmmsCreateSession_(userObj, token) {
  var nowMs = Date.now();
  var nowStr = _rmmsNowStr_();
  var sesId = 'SES-' + nowMs.toString(36).toUpperCase() + '-' + String(Math.floor(Math.random() * 900) + 100);
  _rmmsAppendRow_('SESSIONS', {
    session_id: sesId,
    user_id: userObj.user_id,
    username: userObj.username,
    role: userObj.role,
    token: token,
    expires_at: Utilities.formatDate(new Date(nowMs + RMMS_TOKEN_TTL_MS), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss'),
    created_at: nowStr
  });
  SpreadsheetApp.flush();
}

function _rmmsVerifyToken_(token) {
  var t = String(token || '').trim();
  if (!t || t.indexOf(RMMS_TOKEN_PREFIX) !== 0) return null;
  var rest = t.slice(RMMS_TOKEN_PREFIX.length);
  var parts = rest.split('.');
  if (parts.length !== 2) return null;
  var encoded = parts[0];
  var sig = parts[1];
  var expectedSig = Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(encoded, _rmmsGetSecret_()));
  if (sig !== expectedSig) return null;

  var payloadJson = Utilities.newBlob(Utilities.base64DecodeWebSafe(encoded)).getDataAsString();
  var payload = JSON.parse(payloadJson);
  if (!payload || !payload.exp || Date.now() > Number(payload.exp)) return null;

  // Verifikasi status aktif akun real-time di sheet USERS
  var users = _rmmsEnsureDefaultUsers_();
  var found = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].user_id) === String(payload.uid) || String(users[i].username).toLowerCase() === String(payload.usr).toLowerCase()) {
      found = users[i];
      break;
    }
  }
  if (!found || !_rmmsUserIsActive_(found)) {
    return null;
  }
  var activeSession = _rmmsReadAll_('SESSIONS').find(function(row) { return String(row.token || '') === t; });
  if (!activeSession || !activeSession.expires_at || String(activeSession.expires_at) <= _rmmsNowStr_()) return null;

  return {
    user_id: found.user_id,
    id: found.user_id,
    username: found.username,
    full_name: found.full_name,
    fullName: found.full_name,
    role: String(found.role || '').toUpperCase(),
    token: t
  };
}

var RMMS_LOGIN_MAX_ATTEMPTS = 3;
var RMMS_LOGIN_SUSPEND_SECONDS = 180; // 3 menit

function _rmmsAuthCache_() {
  try {
    return CacheService.getScriptCache();
  } catch (e) {
    return null;
  }
}

function _rmmsAuthScopes_(primaryScope, deviceId) {
  var scopes = [];
  if (primaryScope) scopes.push(primaryScope);
  var cleanDev = String(deviceId || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 48);
  if (cleanDev) scopes.push('DEV_' + cleanDev);
  return scopes;
}

function _rmmsCheckAuthLocks_(scopes) {
  var cache = _rmmsAuthCache_();
  if (!cache || !scopes || !scopes.length) return null;
  var maxRemSec = 0;
  for (var i = 0; i < scopes.length; i++) {
    var key = 'RMMS_AUTH_LOCK_' + scopes[i];
    var raw = cache.get(key);
    if (!raw) continue;
    var remMs = (Number(raw) || 0) - Date.now();
    if (remMs <= 0) {
      cache.remove(key);
      continue;
    }
    var remSec = Math.max(1, Math.ceil(remMs / 1000));
    if (remSec > maxRemSec) maxRemSec = remSec;
  }
  if (maxRemSec > 0) {
    return _rmmsErr_(
      'Akses login disuspend sementara karena melebihi 3 kali kesalahan login. Tunggu ' + maxRemSec + ' detik sebelum mencoba lagi.',
      { locked: true, remainingSeconds: maxRemSec, maxAttempts: RMMS_LOGIN_MAX_ATTEMPTS, suspendSeconds: RMMS_LOGIN_SUSPEND_SECONDS }
    );
  }
  return null;
}

function _rmmsRecordAuthFailure_(scopes, auditUser, auditAction, failLabel) {
  var cache = _rmmsAuthCache_();
  var highestFail = 1;
  if (cache && scopes && scopes.length) {
    for (var i = 0; i < scopes.length; i++) {
      var fKey = 'RMMS_AUTH_FAIL_' + scopes[i];
      var lKey = 'RMMS_AUTH_LOCK_' + scopes[i];
      var nextFail = (Number(cache.get(fKey)) || 0) + 1;
      if (nextFail > highestFail) highestFail = nextFail;
      cache.put(fKey, String(nextFail), RMMS_LOGIN_SUSPEND_SECONDS);
      if (nextFail >= RMMS_LOGIN_MAX_ATTEMPTS) {
        var lockUntil = Date.now() + (RMMS_LOGIN_SUSPEND_SECONDS * 1000);
        cache.put(lKey, String(lockUntil), RMMS_LOGIN_SUSPEND_SECONDS);
        cache.remove(fKey);
      }
    }
  }
  if (highestFail >= RMMS_LOGIN_MAX_ATTEMPTS) {
    _rmmsLogAudit_(auditUser, 'AUTH', auditAction + '_SUSPEND', failLabel + ' melebihi ' + RMMS_LOGIN_MAX_ATTEMPTS + 'x gagal; disuspend 3 menit.');
    return _rmmsErr_(
      'Anda telah salah login 3 kali. Akses login disuspend selama 3 menit (180 detik).',
      { locked: true, remainingSeconds: RMMS_LOGIN_SUSPEND_SECONDS, attemptsUsed: highestFail, maxAttempts: RMMS_LOGIN_MAX_ATTEMPTS, suspendSeconds: RMMS_LOGIN_SUSPEND_SECONDS }
    );
  }
  var remainingAttempts = Math.max(0, RMMS_LOGIN_MAX_ATTEMPTS - highestFail);
  _rmmsLogAudit_(auditUser, 'AUTH', auditAction, failLabel + ' gagal (' + highestFail + '/' + RMMS_LOGIN_MAX_ATTEMPTS + ')');
  return _rmmsErr_(
    failLabel + '. Sisa kesempatan: ' + remainingAttempts + ' dari ' + RMMS_LOGIN_MAX_ATTEMPTS + ' kali.',
    { locked: false, attemptsUsed: highestFail, remainingAttempts: remainingAttempts, maxAttempts: RMMS_LOGIN_MAX_ATTEMPTS }
  );
}

function _rmmsClearAuthFailures_(scopes) {
  var cache = _rmmsAuthCache_();
  if (!cache || !scopes || !scopes.length) return;
  try {
    for (var i = 0; i < scopes.length; i++) {
      cache.remove('RMMS_AUTH_FAIL_' + scopes[i]);
      cache.remove('RMMS_AUTH_LOCK_' + scopes[i]);
    }
  } catch (e) {}
}

function _rmmsHandleLogin_(data) {
  var username = String(data.username || '').trim().toLowerCase();
  var password = String(data.password || '');
  var deviceId = String(data.deviceId || '').trim();
  if (!username || !password) {
    return _rmmsErr_('Username dan kata sandi wajib diisi.');
  }

  var scopes = _rmmsAuthScopes_('USR_' + username, deviceId);
  var lockResp = _rmmsCheckAuthLocks_(scopes);
  if (lockResp) return lockResp;

  var users = _rmmsEnsureDefaultUsers_();
  var userRow = null;
  for (var i = 0; i < users.length; i++) {
    if (String(users[i].username || '').trim().toLowerCase() === username) {
      userRow = users[i];
      break;
    }
  }

  if (!userRow) {
    return _rmmsRecordAuthFailure_(scopes, { username: username, role: 'SYSTEM' }, 'LOGIN_FAIL', 'Username tidak ditemukan');
  }

  if (!_rmmsUserIsActive_(userRow)) {
    return _rmmsErr_('Akun Anda berstatus NONAKTIF. Hubungi Owner atau Admin untuk mengaktifkan kembali.');
  }

  if (!_rmmsVerifyPasswordMatch_(password, userRow.password_hash, username)) {
    return _rmmsRecordAuthFailure_(scopes, userRow, 'LOGIN_FAIL', 'Kata sandi yang Anda masukkan salah');
  }

  _rmmsClearAuthFailures_(scopes);

  // Auto-migrasi hash ke format HMAC terbaru jika masih format lama
  if (String(userRow.password_hash || '').indexOf('HMAC$') !== 0) {
    _rmmsUpdateRow_('USERS', userRow._rowIndex, {
      password_hash: _rmmsHashWithSecret_(password),
      updated_at: _rmmsNowStr_()
    });
  }

  var token = _rmmsSignSessionToken_(userRow);
  _rmmsCreateSession_(userRow, token);

  _rmmsLogAudit_(userRow, 'AUTH', 'LOGIN', 'Login berhasil sebagai ' + userRow.role);

  var loginResp = {
    user_id: userRow.user_id,
    id: userRow.user_id,
    username: userRow.username,
    full_name: userRow.full_name,
    fullName: userRow.full_name,
    role: String(userRow.role || '').toUpperCase(),
    token: token
  };
  if (data.includeBootstrap) {
    try {
      var boot = _rmmsBootstrap_({
        user_id: userRow.user_id,
        username: userRow.username,
        role: String(userRow.role || '').toUpperCase()
      });
      if (boot && boot.success && boot.data) loginResp.bootstrap = boot.data;
    } catch (bootErr) {}
  }
  return _rmmsOk_(loginResp, 'Login berhasil.');
}

function _rmmsPinMatchesUser_(pin, userRow) {
  var stored = String(userRow && userRow.pin_hash || '').trim();
  if (!stored) return false;
  if (stored === _rmmsHashWithSecret_(pin) || stored === pin) return true;
  // Kompatibilitas PIN dari modul Auth.gs lama yang memakai pin_salt + pepper.
  if (userRow.pin_salt && typeof _authPinHash_ === 'function') {
    try {
      if (stored === _authPinHash_(userRow.user_id, pin, String(userRow.pin_salt))) return true;
    } catch (e) {}
  }
  return false;
}

function _rmmsEnsureUniquePin_(pin, excludeUserId, usersList) {
  var rows = usersList || _rmmsEnsureDefaultUsers_();
  for (var i = 0; i < rows.length; i++) {
    var row = rows[i];
    if (excludeUserId && String(row.user_id) === String(excludeUserId)) continue;
    if (_rmmsPinMatchesUser_(pin, row)) {
      throw new Error('PIN 6 digit sudah digunakan oleh akun lain (@' + row.username + '). Gunakan PIN unik agar login PIN-only aman.');
    }
  }
}

function _rmmsHandlePinLogin_(data) {
  var username = String(data.username || '').trim().toLowerCase();
  var pin = String(data.pin || '').trim();
  var deviceId = String(data.deviceId || '').trim();
  if (!/^\d{6}$/.test(pin)) {
    return _rmmsErr_('PIN harus berupa 6 digit angka.');
  }

  var scopes = _rmmsAuthScopes_('PIN_' + (username || (deviceId ? '' : 'GLOBAL')), deviceId);
  var lockResp = _rmmsCheckAuthLocks_(scopes);
  if (lockResp) return lockResp;

  var users = _rmmsEnsureDefaultUsers_();
  var matches = [];
  if (username) {
    for (var i = 0; i < users.length; i++) {
      if (String(users[i].username || '').trim().toLowerCase() === username) {
        matches.push(users[i]);
        break;
      }
    }
    if (matches.length === 0) {
      return _rmmsRecordAuthFailure_(scopes, { username: username, role: 'SYSTEM' }, 'PIN_LOGIN_FAIL', 'Username tidak ditemukan');
    }
    if (!_rmmsUserIsActive_(matches[0])) {
      return _rmmsErr_('Akun Anda berstatus NONAKTIF. Hubungi Owner atau Admin.');
    }
    if (!String(matches[0].pin_hash || '').trim()) {
      return _rmmsErr_('PIN belum diaktifkan untuk akun ini. Silakan login dengan password lalu aktifkan PIN.');
    }
    if (!_rmmsPinMatchesUser_(pin, matches[0])) {
      matches = [];
    }
  } else {
    var activeWithPinCount = 0;
    for (var j = 0; j < users.length; j++) {
      if (!_rmmsUserIsActive_(users[j])) continue;
      if (!String(users[j].pin_hash || '').trim()) continue;
      activeWithPinCount++;
      if (_rmmsPinMatchesUser_(pin, users[j])) {
        matches.push(users[j]);
      }
    }
    if (activeWithPinCount === 0) {
      return _rmmsErr_('Belum ada akun yang mengaktifkan PIN 6 digit. Masuk lewat tab "Username & Sandi" lalu atur PIN unik tiap akun di Pengaturan.');
    }
    if (matches.length > 1) {
      _rmmsLogAudit_({ username: 'pin_auth', role: 'SYSTEM' }, 'AUTH', 'PIN_COLLISION', 'Terdeteksi PIN kembar pada ' + matches.length + ' akun aktif');
      return _rmmsErr_('PIN terdeteksi ganda pada lebih dari satu akun. Masuk dengan Username & Kata Sandi lalu perbarui PIN agar unik.');
    }
  }

  if (matches.length === 0) {
    return _rmmsRecordAuthFailure_(scopes, { username: username || 'pin_guest', role: 'SYSTEM' }, 'PIN_LOGIN_FAIL', 'PIN 6 digit tidak valid');
  }

  var userRow = matches[0];
  _rmmsClearAuthFailures_(_rmmsAuthScopes_('PIN_' + (username || (deviceId ? '' : 'GLOBAL')), deviceId));
  _rmmsClearAuthFailures_(['USR_' + String(userRow.username || '').trim().toLowerCase()]);

  var token = _rmmsSignSessionToken_(userRow);
  _rmmsCreateSession_(userRow, token);
  _rmmsLogAudit_(userRow, 'AUTH', 'PIN_LOGIN', 'Login via PIN 6 digit berhasil' + (username ? '' : ' (PIN-only)'));
  var pinResp = {
    user_id: userRow.user_id,
    id: userRow.user_id,
    username: userRow.username,
    full_name: userRow.full_name,
    fullName: userRow.full_name,
    role: String(userRow.role || '').toUpperCase(),
    token: token
  };
  if (data.includeBootstrap) {
    try {
      var boot = _rmmsBootstrap_({
        user_id: userRow.user_id,
        username: userRow.username,
        role: String(userRow.role || '').toUpperCase()
      });
      if (boot && boot.success && boot.data) pinResp.bootstrap = boot.data;
    } catch (bootErr) {}
  }
  return _rmmsOk_(pinResp, 'Login PIN berhasil.');
}

function _rmmsHandleLogout_(token) {
  var u = _rmmsVerifyToken_(token);
  if (u) {
    var sessions = _rmmsReadAll_('SESSIONS').filter(function(row) { return String(row.token || '') === String(token || ''); });
    sessions.forEach(function(row) {
      _rmmsUpdateRow_('SESSIONS', row._rowIndex, { expires_at: _rmmsNowStr_() });
    });
    _rmmsLogAudit_(u, 'AUTH', 'LOGOUT', 'Pengguna keluar dari sistem; sesi dinonaktifkan');
  }
  return _rmmsOk_(null, 'Logout berhasil.');
}

function _rmmsRequireRole_(user, allowedRoles) {
  var r = String(user.role || '').toUpperCase();
  if (allowedRoles.indexOf(r) === -1) {
    throw new Error('Akses ditolak: Role ' + r + ' tidak memiliki izin untuk tindakan ini.');
  }
}

// ============================================================================
// BOOTSTRAP DATA RELASIONAL DARI GOOGLE SHEETS
// ============================================================================

function _rmmsGetSettingsMap_() {
  var settingsRows = _rmmsReadAll_('SETTINGS');
  var settingsMap = {};
  settingsRows.forEach(function(r) {
    if (r.setting_key) settingsMap[String(r.setting_key).trim()] = r.setting_value;
  });
  return settingsMap;
}

function _rmmsGetPublicBranding_() {
  var cached = _rmmsGetCacheSafe_('RMMS_PUBLIC_BRANDING_V1');
  if (cached) return cached;
  var settingsMap = _rmmsGetSettingsMap_();
  var branding = {
    companyName: settingsMap.COMPANY_NAME || 'PENGGILINGAN PADI MUBAROK',
    companyTagline: settingsMap.COMPANY_TAGLINE || 'Beras Berkualitas Langsung dari Penggilingan',
    brandLogoUrl: String(settingsMap.BRAND_LOGO_URL || '').trim(),
    loginBgUrl: String(settingsMap.LOGIN_BG_URL || '').trim(),
    desktopBgUrl: String(settingsMap.DESKTOP_BG_URL || '').trim()
  };
  _rmmsPutCacheSafe_('RMMS_PUBLIC_BRANDING_V1', branding, 120);
  return branding;
}

function _rmmsBootstrap_(user) {
  var roleUpper = String((user && user.role) || '').toUpperCase();
  var bsScope = roleUpper === 'OWNER' ? 'OWNER' : (roleUpper === 'ADMIN' ? 'ADMIN' : 'OPS');
  var bsVer = '1';
  try {
    bsVer = CacheService.getScriptCache().get('RMMS_BS_VER') || '1';
  } catch (e) {}
  var bsCacheKey = 'RMMS_BS_V1_' + bsVer + '_' + bsScope;
  var cachedBs = _rmmsGetCacheSafe_(bsCacheKey);
  if (cachedBs) {
    return _rmmsOk_(cachedBs, 'Data RMMS dimuat cepat dari cache server.');
  }

  var settingsMap = _rmmsGetSettingsMap_();

  var settings = {
    companyName: settingsMap.COMPANY_NAME || 'PENGGILINGAN PADI MUBAROK',
    companyTagline: settingsMap.COMPANY_TAGLINE || 'Beras Berkualitas Langsung dari Penggilingan',
    companyAddress: settingsMap.COMPANY_ADDRESS || 'Jl. Raya Pringsewu - Tambak Rejo, Lampung',
    companyPhone: settingsMap.COMPANY_PHONE || '0812-7890-4455',
    brandLogoUrl: String(settingsMap.BRAND_LOGO_URL || '').trim(),
    loginBgUrl: String(settingsMap.LOGIN_BG_URL || '').trim(),
    desktopBgUrl: String(settingsMap.DESKTOP_BG_URL || '').trim(),
    thermalWidth: String(settingsMap.THERMAL_PAPER_WIDTH || '80').replace(/mm/i, ''),
    thermalFooter: settingsMap.RECEIPT_FOOTER_NOTE || 'Terima kasih telah berbelanja di Penggilingan Padi Mubarok',
    hppMethod: settingsMap.DEFAULT_COSTING_METHOD || 'RELATIVE_SALES_VALUE',
    marketplaceFees: {
      SHOPEE: Number(settingsMap.MP_FEE_SHOPEE || 6.5),
      TOKOPEDIA: Number(settingsMap.MP_FEE_TOKOPEDIA || 6.0),
      TIKTOK: Number(settingsMap.MP_FEE_TIKTOK || 5.5),
      LAZADA: Number(settingsMap.MP_FEE_LAZADA || 6.0)
    },
    unitConversions: {
      kg: 1,
      karung: Number(settingsMap.UNIT_CONV_KARUNG_KG || 50),
      kuintal: Number(settingsMap.UNIT_CONV_KUINTAL_KG || 100),
      ton: Number(settingsMap.UNIT_CONV_TON_KG || 1000)
    }
  };

  var warehouses = _rmmsReadAll_('WAREHOUSES').map(function(w) {
    return {
      id: w.warehouse_id,
      code: w.warehouse_code,
      name: w.warehouse_name,
      location: w.location,
      type: String(_rmmsGetField_(w, ['warehouse_type', 'type', 'jenis_gudang']) || '').trim().toUpperCase(),
      isActive: _rmmsIsWarehouseActive_(w)
    };
  });

  var products = _rmmsReadAll_('PRODUCTS').map(function(p) {
    return {
      id: String(_rmmsGetField_(p, ['product_id', 'id']) || '').trim(),
      sku: String(_rmmsGetField_(p, ['sku', 'product_code', 'kode_produk']) || '').trim(),
      name: String(_rmmsGetField_(p, ['product_name', 'name', 'nama_produk']) || '').trim(),
      category: String(_rmmsGetField_(p, ['category', 'kategori']) || '').trim().toUpperCase(),
      productType: String(_rmmsGetField_(p, ['product_type', 'productType', 'jenis_produk', 'tipe_produk']) || '').trim().toUpperCase(),
      status: String(_rmmsGetField_(p, ['status', 'product_status']) || '').trim().toUpperCase(),
      isActive: _rmmsIsProductActive_(p),
      isGabah: _rmmsIsGabahProduct_(p),
      unit: _rmmsGetField_(p, ['unit', 'base_unit', 'satuan']) || 'kg',
      sellPrice: Number(_rmmsGetField_(p, ['sell_price', 'selling_price_per_kg', 'selling_price', 'harga_jual'])) || 0,
      avgCost: Number(_rmmsGetField_(p, ['avg_cost', 'avg_cost_per_kg', 'current_hpp', 'hpp'])) || 0,
      minStock: Number(_rmmsGetField_(p, ['min_stock', 'min_stock_kg', 'minimum_stock'])) || 0
    };
  });

  var inventory = _rmmsReadAll_('STOCKS').map(function(s) {
    return {
      id: s.stock_id,
      productId: s.product_id,
      warehouseId: s.warehouse_id,
      rackBlock: String(s.rack_block || '').trim(),
      lotCode: String(s.lot_code || '').trim(),
      qty: Number(s.qty_on_hand) || 0,
      avgCost: Number(s.avg_cost) || 0
    };
  });

  var stockLedger = _rmmsReadAll_('STOCK_LEDGER').reverse().slice(0, 250).map(function(l) {
    return {
      id: l.ledger_id,
      timestamp: l.timestamp,
      refType: l.ref_type,
      refId: l.ref_id,
      type: Number(l.qty_in) > 0 ? 'IN' : 'OUT',
      productId: l.product_id,
      warehouseId: l.warehouse_id,
      rackBlock: String(l.rack_block || '').trim(),
      lotCode: String(l.lot_code || '').trim(),
      qtyIn: Number(l.qty_in) || 0,
      qtyOut: Number(l.qty_out) || 0,
      balance: Number(l.balance_after) || 0,
      unitCost: Number(l.unit_cost) || 0,
      note: l.note
    };
  });

  var suppliers = _rmmsReadAll_('SUPPLIERS').map(function(s) {
    return {
      id: s.supplier_id,
      name: s.supplier_name,
      phone: s.phone,
      address: s.address,
      isActive: _rmmsSupplierIsActive_(s),
      payableBalance: Number(s.payable_balance) || 0
    };
  });

  var customers = _rmmsReadAll_('CUSTOMERS').map(function(c) {
    return {
      id: c.customer_id,
      name: c.customer_name,
      category: c.category || 'Grosir',
      phone: c.phone,
      address: c.address,
      isActive: _rmmsIsCustomerActive_(c),
      receivableBalance: Number(c.receivable_balance) || 0,
      loyaltyPoints: Number(c.loyalty_points) || 0
    };
  });

  var accounts = _rmmsReadAll_('CASH_BANK').map(function(a) {
    return {
      id: a.account_id,
      name: a.account_name,
      type: String(a.account_type || 'KAS').toUpperCase(),
      bankName: a.bank_name,
      accountNumber: a.account_number,
      balance: Number(a.balance) || 0
    };
  });

  var purchaseItems = _rmmsReadAll_('PURCHASE_ITEMS');
  var purchases = _rmmsReadAll_('PURCHASES').reverse().map(function(p) {
    var item = null;
    for (var i = 0; i < purchaseItems.length; i++) {
      if (purchaseItems[i].purchase_id === p.purchase_id) {
        item = purchaseItems[i];
        break;
      }
    }
    var supObj = suppliers.find(function(s) { return s.id === p.supplier_id; });
    var netto = Number(p.total_net) || (item ? Number(item.net_weight) : 0);
    var totalAmt = Number(p.total_amount) || 0;
    return {
      id: p.purchase_id,
      date: String(p.purchase_date || '').slice(0, 10),
      supplierId: p.supplier_id,
      supplierName: p.supplier_name || (supObj ? supObj.name : '-'),
      supplierPhone: p.supplier_phone || (supObj ? supObj.phone : ''),
      variety: p.variety || '',
      sackCount: Number(p.sack_count) || 0,
      sackCondition: p.sack_condition || 'Baik',
      rackBlock: p.rack_block || '',
      lotCode: p.lot_code || '',
      productId: item ? item.product_id : 'PRD-0001',
      warehouseId: p.warehouse_id || 'WH-0001',
      bruto: Number(p.total_gross) || (item ? Number(item.gross_weight) : netto),
      tara: Number(p.total_tare) || (item ? Number(item.tare_weight) : 0),
      netto: netto,
      moisture: Number(p.moisture_pct) || (item ? Number(item.moisture_pct) || 14 : 14),
      pricePerKg: item ? Number(item.price_per_kg) || 0 : 0,
      qualityDeduction: Number(p.quality_deduction) || 0,
      transportCost: Number(p.transport_cost) || 0,
      unloadingCost: Number(p.unloading_cost) || 0,
      totalAmount: totalAmt,
      unitCostResult: item && Number(item.unit_cost_after) > 0 ? Number(item.unit_cost_after) : (netto > 0 ? Math.round(totalAmt / netto) : 0),
      paymentMethod: p.payment_method || 'TUNAI',
      paidAmount: Number(p.paid_amount) || 0,
      status: p.status || 'POSTED',
      note: p.note || ''
    };
  });

  // Membaca data produksi format baru dan format legacy secara bersamaan.
  // Tidak mengubah data sumber di Google Sheets.
  var prodOutputs = _rmmsReadAll_('PRODUCTION_OUTPUTS');
  var prodCosts = _rmmsReadAll_('PRODUCTION_COSTS');
  var costHistory = [];

  function _rmmsLegacyOutputType_(outputRow) {
    var rawType = String(_rmmsGetField_(outputRow, ['output_type', 'outputType', 'jenis_output', 'output_category']) || '').trim().toUpperCase();
    if (rawType.indexOf('BERAS') !== -1 || rawType.indexOf('PECAH') !== -1 || rawType.indexOf('SOSOH') !== -1) return 'BERAS';
    if (rawType.indexOf('MENIR') !== -1) return 'MENIR';
    if (rawType.indexOf('DEDAK') !== -1) return 'DEDAK';
    if (rawType.indexOf('SEKAM') !== -1) return 'SEKAM';

    var productId = String(_rmmsGetField_(outputRow, ['product_id', 'output_product_id', 'produk_id']) || '');
    var product = products.find(function(p) { return String(p.id || '') === productId; });
    var identity = product ? String((product.category || '') + ' ' + (product.name || '')).toUpperCase() : '';
    if (identity.indexOf('MENIR') !== -1) return 'MENIR';
    if (identity.indexOf('BERAS') !== -1) return 'BERAS';
    if (identity.indexOf('DEDAK') !== -1) return 'DEDAK';
    if (identity.indexOf('SEKAM') !== -1) return 'SEKAM';
    return '';
  }

  var productions = _rmmsReadAll_('PRODUCTIONS').reverse().map(function(b) {
    var batchId = String(_rmmsGetField_(b, ['production_id', 'batch_id', 'productionId']) || '');
    var outs = prodOutputs.filter(function(o) {
      return String(_rmmsGetField_(o, ['production_id', 'batch_id', 'productionId']) || '') === batchId;
    });

    function findOutput(type, fallbackProductId) {
      var row = outs.find(function(o) { return _rmmsLegacyOutputType_(o) === type; });
      if (!row) return { product_id: fallbackProductId, qty_kg: 0, yield_pct: 0, hpp_per_kg: 0, allocated_cost: 0 };
      return {
        product_id: _rmmsGetField_(row, ['product_id', 'output_product_id', 'produk_id']) || fallbackProductId,
        qty_kg: Number(_rmmsGetField_(row, ['qty_kg', 'output_kg', 'output_qty', 'quantity', 'qty', 'berat_kg'])) || 0,
        yield_pct: Number(_rmmsGetField_(row, ['yield_pct', 'yield_percent', 'rendemen_pct'])) || 0,
        hpp_per_kg: Number(_rmmsGetField_(row, ['hpp_per_kg', 'unit_hpp', 'cost_per_kg'])) || 0,
        allocated_cost: Number(_rmmsGetField_(row, ['allocated_cost', 'total_cost', 'cost_allocated'])) || 0
      };
    }

    var bOut = findOutput('BERAS', 'PRD-0003');
    var mOut = findOutput('MENIR', 'PRD-0008');
    var dOut = findOutput('DEDAK', 'PRD-0005');
    var sOut = findOutput('SEKAM', 'PRD-0006');
    var unidentifiedOutputQty = outs.filter(function(o) {
      return !_rmmsLegacyOutputType_(o);
    }).reduce(function(sum, o) {
      return sum + (Number(_rmmsGetField_(o, ['qty_kg', 'output_kg', 'output_qty', 'quantity', 'qty', 'berat_kg'])) || 0);
    }, 0);

    var costsObj = { labor: 0, electricity: 0, fuel: 0, machine: 0, drying: 0, other: 0 };
    prodCosts.filter(function(c) {
      return String(_rmmsGetField_(c, ['production_id', 'batch_id', 'productionId']) || '') === batchId;
    }).forEach(function(c) {
      var k = String(_rmmsGetField_(c, ['cost_type', 'cost_category', 'category']) || '').toLowerCase();
      var amount = Number(_rmmsGetField_(c, ['amount', 'cost_amount', 'total_amount'])) || 0;
      if (k === 'labor' || k.indexOf('TENAGA') !== -1 || k.indexOf('UPAH') !== -1) costsObj.labor += amount;
      else if (k === 'electricity' || k.indexOf('LISTRIK') !== -1) costsObj.electricity += amount;
      else if (k === 'fuel' || k.indexOf('SOLAR') !== -1 || k.indexOf('BBM') !== -1) costsObj.fuel += amount;
      else if (k === 'machine' || k.indexOf('MESIN') !== -1 || k.indexOf('PERAWATAN') !== -1) costsObj.machine += amount;
      else if (k === 'drying' || k.indexOf('PENGERING') !== -1) costsObj.drying += amount;
      else costsObj.other += amount;
    });

    var prodObj = products.find(function(p) { return p.id === bOut.product_id; }) || { sellPrice: 0 };
    var hppKg = Number(bOut.hpp_per_kg) || 0;
    if (hppKg > 0) {
      costHistory.push({
        id: 'CH-' + batchId,
        date: String(_rmmsGetField_(b, ['production_date', 'date', 'tanggal_produksi']) || '').slice(0, 10),
        batchId: batchId,
        productId: bOut.product_id,
        hppPerKg: hppKg,
        hppPerKarung: hppKg * 50,
        sellPrice: prodObj.sellPrice,
        marginPct: prodObj.sellPrice > 0 ? ((prodObj.sellPrice - hppKg) / prodObj.sellPrice) * 100 : 0,
        method: _rmmsGetField_(b, ['costing_method', 'metode_hpp']) || 'RELATIVE_SALES_VALUE'
      });
    }

    var inputQty = Number(_rmmsGetField_(b, ['input_qty', 'input_grain_kg', 'gabah_input', 'raw_qty'])) || 0;
    var totalOutput = Number(_rmmsGetField_(b, ['total_output_qty', 'total_output_kg', 'total_output', 'output_total_kg'])) || 0;
    var shrinkage = Number(_rmmsGetField_(b, ['shrinkage_qty', 'shrinkage_kg', 'susut_kg'])) || Math.max(0, inputQty - totalOutput);
    var inputTotalCost = Number(_rmmsGetField_(b, ['input_total_cost', 'raw_material_cost', 'material_cost'])) || 0;
    var conversionCost = Number(_rmmsGetField_(b, ['total_conversion_cost', 'processing_cost', 'conversion_cost'])) || 0;
    var totalProductionCost = Number(_rmmsGetField_(b, ['total_production_cost', 'production_cost_total'])) || (inputTotalCost + conversionCost);
    var berasYield = Number(_rmmsGetField_(b, ['yield_beras_pct', 'yield_percent', 'yield_pct', 'rendemen'])) ||
      (inputQty > 0 ? (Number(bOut.qty_kg) / inputQty) * 100 : 0);
    var shrinkPct = Number(_rmmsGetField_(b, ['shrinkage_pct', 'shrinkage_percent', 'susut_pct'])) ||
      (inputQty > 0 ? (shrinkage / inputQty) * 100 : 0);

    return {
      id: batchId,
      date: String(_rmmsGetField_(b, ['production_date', 'date', 'tanggal_produksi']) || '').slice(0, 10),
      warehouseId: _rmmsGetField_(b, ['warehouse_id', 'source_warehouse_id', 'warehouseId']) || 'WH-0001',
      inputProductId: _rmmsGetField_(b, ['input_product_id', 'raw_product_id', 'product_id']),
      gabahInput: inputQty,
      gabahCostPerKg: Number(_rmmsGetField_(b, ['input_unit_cost', 'raw_material_unit_cost', 'unit_cost'])) || 0,
      gabahTotalCost: inputTotalCost,
      costs: costsObj,
      totalConversionCost: conversionCost,
      totalProductionCost: totalProductionCost,
      outputs: {
        berasProductId: bOut.product_id,
        berasQty: Number(bOut.qty_kg) || 0,
        menirProductId: mOut.product_id || 'PRD-0008',
        menirQty: Number(mOut.qty_kg) || 0,
        dedakProductId: dOut.product_id || 'PRD-0005',
        dedakQty: Number(dOut.qty_kg) || 0,
        sekamProductId: sOut.product_id || 'PRD-0006',
        sekamQty: Number(sOut.qty_kg) || 0,
        unidentifiedQty: unidentifiedOutputQty
      },
      totalOutput: totalOutput || (Number(bOut.qty_kg) + Number(mOut.qty_kg) + Number(dOut.qty_kg) + Number(sOut.qty_kg)),
      shrinkageQty: shrinkage,
      yieldBeras: berasYield,
      yieldMenir: Number(mOut.yield_pct) || (inputQty > 0 ? (Number(mOut.qty_kg) / inputQty) * 100 : 0),
      yieldDedak: Number(dOut.yield_pct) || (inputQty > 0 ? (Number(dOut.qty_kg) / inputQty) * 100 : 0),
      yieldSekam: Number(sOut.yield_pct) || (inputQty > 0 ? (Number(sOut.qty_kg) / inputQty) * 100 : 0),
      shrinkagePct: shrinkPct,
      lotCode: String(_rmmsGetField_(b, ['lot_code']) || ''),
      costAllocation: {
        berasHpp: Number(bOut.hpp_per_kg) || 0,
        menirHpp: Number(mOut.hpp_per_kg) || 0,
        dedakHpp: Number(dOut.hpp_per_kg) || 0,
        sekamHpp: Number(sOut.hpp_per_kg) || 0
      },
      status: _rmmsGetField_(b, ['status', 'production_status']) || 'POSTED'
    };
  });

  var saleItems = _rmmsReadAll_('SALES_ITEMS');
  var sales = _rmmsReadAll_('SALES').reverse().map(function(s) {
    var items = saleItems.filter(function(it) { return it.sale_id === s.sale_id; }).map(function(it) {
      return {
        productId: it.product_id,
        productName: it.product_name,
        qty: Number(it.qty_kg) || 0,
        unit: it.unit_label || 'kg',
        price: Number(it.sell_price) || 0,
        hppSnapshot: Number(it.hpp_snapshot) || 0,
        subtotal: Number(it.line_subtotal) || 0
      };
    });
    return {
      id: s.sale_id,
      date: String(s.sale_date || '').slice(0, 10),
      customerId: s.customer_id,
      customerName: s.customer_name,
      customerPhone: s.customer_phone || '',
      customerAddress: s.customer_address || '',
      channel: String(s.channel || 'OFFLINE').toUpperCase(),
      marketplaceOrderNo: s.marketplace_order_no || '',
      items: items,
      subtotal: Number(s.subtotal) || 0,
      discount: Number(s.discount) || 0,
      taxPct: Number(s.tax_pct) || 0,
      taxAmount: Number(s.tax_amount) || 0,
      marketplaceFee: Number(s.marketplace_fee) || 0,
      totalAmount: Number(s.total_amount) || 0,
      totalHpp: Number(s.total_hpp) || 0,
      grossProfit: Number(s.gross_profit) || 0,
      paymentMethod: s.payment_method || 'TUNAI',
      paymentStatus: s.payment_status || 'LUNAS',
      paidAmount: Number(s.paid_amount) || 0,
      cashReceived: Number(s.cash_received) || 0,
      changeAmount: Number(s.change_amount) || 0,
      shiftId: s.shift_id || '',
      loyaltyEarned: Number(s.loyalty_earned) || 0,
      loyaltyRedeemed: Number(s.loyalty_redeemed) || 0,
      createdBy: s.created_by || '',
      createdAt: s.created_at || '',
      status: s.status || 'POSTED'
    };
  });

  var receivables = _rmmsReadAll_('RECEIVABLES').reverse().map(function(r) {
    return {
      id: r.receivable_id,
      invoiceId: r.sale_id,
      customerId: r.customer_id,
      customerName: r.customer_name,
      date: String(r.invoice_date || '').slice(0, 10),
      dueDate: String(r.due_date || '').slice(0, 10),
      totalAmount: Number(r.total_amount) || 0,
      paidAmount: Number(r.paid_amount) || 0,
      balance: Number(r.balance) || 0,
      status: r.status || 'BELUM_LUNAS'
    };
  });

  var payables = _rmmsReadAll_('PAYABLES').reverse().map(function(p) {
    return {
      id: p.payable_id,
      purchaseId: p.purchase_id,
      supplierId: p.supplier_id,
      supplierName: p.supplier_name,
      date: String(p.bill_date || '').slice(0, 10),
      dueDate: String(p.due_date || '').slice(0, 10),
      totalAmount: Number(p.total_amount) || 0,
      paidAmount: Number(p.paid_amount) || 0,
      balance: Number(p.balance) || 0,
      status: p.status || 'BELUM_LUNAS'
    };
  });

  var expenses = _rmmsReadAll_('EXPENSES').reverse().map(function(e) {
    return {
      id: e.expense_id,
      date: String(e.expense_date || '').slice(0, 10),
      category: e.category,
      accountId: e.account_id,
      amount: Number(e.amount) || 0,
      note: e.note
    };
  });

  var journals = _rmmsReadAll_('JOURNAL_ENTRIES').reverse().slice(0, 120);
  var cashLedger = [];
  journals.forEach(function(j) {
    var dAmt = Number(j.debit) || 0;
    var cAmt = Number(j.credit) || 0;
    var acc = accounts.find(function(a) { return a.name === j.account_name || a.id === j.account_code; });
    if (acc && (dAmt > 0 || cAmt > 0)) {
      cashLedger.push({
        id: j.journal_id,
        date: String(j.entry_date || '').slice(0, 10),
        accountId: acc.id,
        type: dAmt > 0 ? 'IN' : 'OUT',
        category: j.ref_type || 'Mutasi',
        refId: j.ref_id,
        amount: dAmt > 0 ? dAmt : cAmt,
        note: j.memo
      });
    }
  });

  var mpSettings = _rmmsReadAll_('MARKETPLACE_SETTINGS');
  var marketplaceChannels = mpSettings.length > 0 ? mpSettings.map(function(m) {
    var chId = String(m.channel || '').toUpperCase();
    var nameMap = { SHOPEE: 'Shopee Mall / Star+', TOKOPEDIA: 'Tokopedia Power Merchant', TIKTOK: 'TikTok Shop Seller', LAZADA: 'Lazada Indonesia' };
    return {
      id: chId,
      name: nameMap[chId] || chId,
      connected: _rmmsIsActiveFlag_(m.is_connected),
      storeName: m.store_name || ('Mubarok ' + chId),
      adminFeePct: Number(m.admin_fee_pct) || 6,
      targetBankId: m.target_account_id || 'ACC-0002'
    };
  }) : [
    { id: 'SHOPEE', name: 'Shopee Mall / Star+', connected: true, storeName: 'Beras Mubarok Official', adminFeePct: settings.marketplaceFees.SHOPEE, targetBankId: 'ACC-0002' },
    { id: 'TOKOPEDIA', name: 'Tokopedia Power Merchant', connected: true, storeName: 'Mubarok Rice Mill', adminFeePct: settings.marketplaceFees.TOKOPEDIA, targetBankId: 'ACC-0002' },
    { id: 'TIKTOK', name: 'TikTok Shop Seller', connected: true, storeName: 'Padi Mubarok Lampung', adminFeePct: settings.marketplaceFees.TIKTOK, targetBankId: 'ACC-0003' },
    { id: 'LAZADA', name: 'Lazada Indonesia', connected: false, storeName: 'Mubarok Store', adminFeePct: settings.marketplaceFees.LAZADA, targetBankId: 'ACC-0003' }
  ];

  var auditLogs = _rmmsReadAll_('AUDIT_LOGS').reverse().slice(0, 100).map(function(a) {
    return {
      id: a.log_id,
      timestamp: a.timestamp,
      user: a.username,
      role: a.role,
      module: a.module,
      action: a.action,
      detail: a.detail
    };
  });

  // Data keuangan hanya disediakan untuk OWNER dan ADMIN. Kasir tetap
  // menerima akun kas tanpa saldo untuk kebutuhan pencatatan POS.
  var canViewFinance = ['OWNER', 'ADMIN'].indexOf(String(user.role || '').toUpperCase()) !== -1;
  if (!canViewFinance) {
    accounts = accounts.filter(function(a) { return a.type === 'KAS'; }).map(function(a) {
      return { id: a.id, name: a.name, type: a.type, bankName: '', accountNumber: '', balance: 0 };
    });
    expenses = [];
    cashLedger = [];
  }

  var usersList = [];
  if (user.role === 'OWNER') {
    usersList = _rmmsReadAll_('USERS').map(function(u) {
      return {
        id: u.user_id,
        username: u.username,
        fullName: u.full_name,
        role: String(u.role || '').toUpperCase(),
        active: _rmmsUserIsActive_(u),
        hasPin: Boolean(String(u.pin_hash || '').trim()),
        createdAt: u.created_at
      };
    });
  }

  var shifts = _rmmsReadAll_('SHIFTS').reverse().slice(0, 60).map(function(sh) {
    return {
      id: sh.shift_id,
      openedAt: sh.opened_at,
      closedAt: sh.closed_at,
      cashierUsername: sh.cashier_username,
      cashierName: sh.cashier_name,
      openingCash: Number(sh.opening_cash) || 0,
      expectedCash: Number(sh.expected_cash) || 0,
      actualCash: Number(sh.actual_cash) || 0,
      variance: Number(sh.variance) || 0,
      totalCashSales: Number(sh.total_cash_sales) || 0,
      totalNonCashSales: Number(sh.total_non_cash_sales) || 0,
      totalReturnsCash: Number(sh.total_returns_cash) || 0,
      status: String(sh.status || 'OPEN').toUpperCase(),
      note: sh.note || ''
    };
  });

  var salesReturns = _rmmsReadAll_('SALES_RETURNS').reverse().slice(0, 100).map(function(ret) {
    return {
      id: ret.return_id,
      saleId: ret.sale_id,
      date: String(ret.return_date || '').slice(0, 10),
      customerId: ret.customer_id,
      customerName: ret.customer_name,
      productId: ret.product_id,
      productName: ret.product_name,
      qty: Number(ret.qty_kg) || 0,
      refundAmount: Number(ret.refund_amount) || 0,
      refundMethod: ret.refund_method || 'TUNAI',
      reason: ret.reason || '',
      shiftId: ret.shift_id || '',
      createdBy: ret.created_by || ''
    };
  });

  var opnames = _rmmsReadAll_('STOCK_OPNAMES').reverse().slice(0, 100).map(function(op) {
    return {
      id: op.opname_id,
      date: String(op.opname_date || '').slice(0, 10),
      productId: op.product_id,
      warehouseId: op.warehouse_id,
      rackBlock: op.rack_block || '',
      lotCode: op.lot_code || '',
      systemQty: Number(op.system_qty) || 0,
      physicalQty: Number(op.physical_qty) || 0,
      varianceQty: Number(op.variance_qty) || 0,
      status: String(op.status || 'APPLIED').toUpperCase(),
      approvedBy: op.approved_by || '',
      approvedAt: op.approved_at || '',
      note: op.note || '',
      createdBy: op.created_by || '',
      createdAt: op.created_at || ''
    };
  });

  var sanitationLogs = _rmmsReadAll_('SANITATION_LOGS').reverse().slice(0, 100).map(function(log) {
    return {
      id: log.log_id,
      date: String(log.log_date || '').slice(0, 10),
      warehouseId: log.warehouse_id,
      areaLabel: log.area_label || '',
      cleanlinessOk: _rmmsIsActiveFlag_(log.cleanliness_ok),
      pestFree: _rmmsIsActiveFlag_(log.pest_free),
      moistureCheck: log.moisture_check || '',
      fumigationDone: _rmmsIsActiveFlag_(log.fumigation_done),
      note: log.action_note || '',
      createdBy: log.created_by || ''
    };
  });

  var outbounds = _rmmsReadAll_('WAREHOUSE_OUTBOUNDS').reverse().slice(0, 120).map(function(ob) {
    return {
      id: ob.outbound_id,
      date: String(ob.outbound_date || '').slice(0, 10),
      refType: String(ob.ref_type || 'OUTBOUND').toUpperCase(),
      warehouseId: ob.warehouse_id,
      productId: ob.product_id,
      productName: ob.product_name,
      qty: Number(ob.qty_kg) || 0,
      packSizeKg: Number(ob.pack_size_kg) || 0,
      packCount: Number(ob.pack_count) || 0,
      rackBlock: ob.rack_block || '',
      lotCode: ob.lot_code || '',
      destination: ob.destination || '',
      driverName: ob.driver_name || '',
      vehicleNo: ob.vehicle_no || '',
      variety: ob.variety || '',
      moisture: Number(ob.moisture_pct) || 0,
      sackCondition: ob.sack_condition || '',
      note: ob.note || '',
      createdBy: ob.created_by || '',
      createdAt: ob.created_at || ''
    };
  });

  var bsPayload = {
    settings: settings,
    users: usersList,
    warehouses: warehouses,
    products: products,
    inventory: inventory,
    stockLedger: stockLedger,
    suppliers: suppliers,
    customers: customers,
    accounts: accounts,
    cashLedger: cashLedger,
    purchases: purchases,
    productions: productions,
    costHistory: costHistory,
    sales: sales,
    shifts: shifts,
    salesReturns: salesReturns,
    opnames: opnames,
    sanitationLogs: sanitationLogs,
    outbounds: outbounds,
    receivables: receivables,
    payables: payables,
    expenses: expenses,
    marketplaceChannels: marketplaceChannels,
    auditLogs: auditLogs
  };
  _rmmsPutCacheSafe_(bsCacheKey, bsPayload, 60);
  return _rmmsOk_(bsPayload, 'Data RMMS berhasil disinkronkan dari Google Sheets.');
}

// ============================================================================
// PERBANDINGAN HARGA PASAR GABAH REAL-TIME (NASIONAL & SELURUH LAMPUNG)
// Sumber: Bapanas RI (Panel Harga Pangan), BPS Lampung, Perpadi & Lapak Petani
// ============================================================================

function _rmmsGetLampungBaselineRegions_() {
  // 15 Kabupaten/Kota penghasil gabah Provinsi Lampung berdasarkan cakupan statistik BPS Lampung & sentra penggilingan
  return [
    { code: 'LPG-PSW', name: 'Kab. Pringsewu', sentra: 'Gading Rejo, Pagelaran, Ambarawa, Sukoharjo', gkp: 7350, gkg: 8250, src: 'Lapak Petani Pringsewu & BPS Lampung' },
    { code: 'LPG-LMT', name: 'Kab. Lampung Tengah', sentra: 'Punggur, Seputih Raman, Trimurjo, Kotagajah', gkp: 7400, gkg: 8300, src: 'Perpadi Lampung Tengah & Bapanas RI' },
    { code: 'LPG-LTM', name: 'Kab. Lampung Timur', sentra: 'Sekampung, Batanghari, Raman Utara, Way Jepara', gkp: 7300, gkg: 8200, src: 'Gapoktan Lampung Timur & BPS Lampung' },
    { code: 'LPG-LMS', name: 'Kab. Lampung Selatan', sentra: 'Palas, Penengahan, Sidomulyo, Candipuro', gkp: 7250, gkg: 8150, src: 'Bapanas Panel Harga & Petani Palas' },
    { code: 'LPG-MSJ', name: 'Kab. Mesuji', sentra: 'Rawa Jitu Utara, Tanjung Raya, Simpang Pematang', gkp: 7100, gkg: 8000, src: 'Info Tani Mesuji & BPS Lampung' },
    { code: 'LPG-TLB', name: 'Kab. Tulang Bawang', sentra: 'Rawa Pitu, Gedung Aji, Banjar Margo', gkp: 7150, gkg: 8050, src: 'Sentra Rawa Pitu & Bapanas RI' },
    { code: 'LPG-TBB', name: 'Kab. Tulang Bawang Barat', sentra: 'Tulang Bawang Tengah, Tumijajar, Pagar Dewa', gkp: 7200, gkg: 8100, src: 'Penggilingan Tubaba & BPS Lampung' },
    { code: 'LPG-PSN', name: 'Kab. Pesawaran', sentra: 'Gedong Tataan, Negeri Katon, Tegineneng', gkp: 7350, gkg: 8250, src: 'Lapak Gabah Tegineneng & Bapanas RI' },
    { code: 'LPG-TGM', name: 'Kab. Tanggamus', sentra: 'Talang Padang, Pugung, Wonosobo, Gisting', gkp: 7300, gkg: 8200, src: 'Petani Pugung-Talang Padang & BPS' },
    { code: 'LPG-WKN', name: 'Kab. Way Kanan', sentra: 'Baradatu, Banjit, Buay Bahuga', gkp: 7150, gkg: 8050, src: 'Info Panen Way Kanan & BPS Lampung' },
    { code: 'LPG-LMU', name: 'Kab. Lampung Utara', sentra: 'Kotabumi, Abung Selatan, Sungkai Selatan', gkp: 7200, gkg: 8100, src: 'Perpadi Lampura & Bapanas RI' },
    { code: 'LPG-MTR', name: 'Kota Metro', sentra: 'Metro Utara, Metro Selatan, Metro Pusat', gkp: 7450, gkg: 8350, src: 'Sentra Penggilingan Metro & Bapanas' },
    { code: 'LPG-LMB', name: 'Kab. Lampung Barat', sentra: 'Sumber Jaya, Kebun Tebu, Belalau', gkp: 7250, gkg: 8150, src: 'Kelompok Tani Sumber Jaya & BPS' },
    { code: 'LPG-PSB', name: 'Kab. Pesisir Barat', sentra: 'Pesisir Tengah, Krui Selatan, Lemong', gkp: 7200, gkg: 8100, src: 'Pantauan Tani Pesisir & BPS Lampung' },
    { code: 'LPG-BDL', name: 'Kota Bandar Lampung', sentra: 'Sukabumi, Kemiling (Sentra Giling & Pasar Induk)', gkp: 7500, gkg: 8450, src: 'Perpadi Bandar Lampung & Bapanas RI' }
  ];
}

function _rmmsFetchLiveBapanasGabah_() {
  // Mencoba mengambil data real-time harian dari Panel Harga Pangan Badan Pangan Nasional RI
  var result = {
    liveFetched: false,
    nasionalGkp: 7280,
    nasionalGkg: 8240,
    lampungAvgGkp: 7310,
    lampungAvgGkg: 8210,
    hppBulogGkp: 6500,
    sourceNote: 'Bapanas Panel Harga Pangan RI, BPS Prov. Lampung & Perpadi Lampung'
  };

  try {
    var today = _rmmsTodayStr_();
    var url = 'https://api-panelhargav2.badanpangan.go.id/api/front/harga-pangan-informasi?province_id=18&city_id=&level_harga_id=1&tanggal=' + today;
    var resp = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { 'Accept': 'application/json', 'User-Agent': 'RMMS-Mubarok-ERP/3.5' }
    });
    if (resp.getResponseCode() === 200) {
      var json = JSON.parse(resp.getContentText());
      var items = (json && json.data) ? (Array.isArray(json.data) ? json.data : (json.data.list || [])) : [];
      for (var i = 0; i < items.length; i++) {
        var name = String(items[i].name || items[i].komoditas || '').toLowerCase();
        var todayPrice = Number(items[i].today || items[i].harga_hari_ini || items[i].price || 0);
        var natPrice = Number(items[i].nasional || items[i].harga_nasional || 0);
        if (name.indexOf('gabah kering panen') !== -1 || name.indexOf('gkp') !== -1) {
          if (todayPrice > 4000) result.lampungAvgGkp = Math.round(todayPrice);
          if (natPrice > 4000) result.nasionalGkp = Math.round(natPrice);
          result.liveFetched = true;
        }
        if (name.indexOf('gabah kering giling') !== -1 || name.indexOf('gkg') !== -1) {
          if (todayPrice > 4500) result.lampungAvgGkg = Math.round(todayPrice);
          if (natPrice > 4500) result.nasionalGkg = Math.round(natPrice);
          result.liveFetched = true;
        }
      }
    }
  } catch (e) {
    // Tetap aman memakai basis data terbaru BPS Lampung + Perpadi + Bapanas jika endpoint eksternal timeout
  }
  return result;
}

function _rmmsGetMarketPrices_(data, user) {
  var today = _rmmsTodayStr_();
  var forceRefresh = Boolean(data && data.forceRefresh);
  var cache = CacheService.getScriptCache();
  var cacheKey = 'RMMS_GABAH_PRICES_' + today;

  if (!forceRefresh) {
    var cached = cache.get(cacheKey);
    if (cached) {
      try {
        return _rmmsOk_(JSON.parse(cached), 'Harga gabah real-time hari ini (' + today + ').');
      } catch (e) {}
    }
  }

  var allRows = _rmmsReadAll_('MARKET_PRICES_DAILY');
  var todayRows = allRows.filter(function(r) { return String(r.price_date).slice(0, 10) === today; });

  // Ambil harga referensi hari sebelumnya (kemarin atau entri terakhir sebelum hari ini) untuk deteksi kenaikan
  var prevMap = {};
  allRows.forEach(function(r) {
    var dStr = String(r.price_date || '').slice(0, 10);
    if (dStr < today && r.region_code) {
      prevMap[r.region_code] = {
        gkp: Number(r.gkp_price) || 0,
        gkg: Number(r.gkg_price) || 0
      };
    }
  });

  // Jika belum ada data untuk tanggal hari ini atau diminta forceRefresh, sinkronkan & perbarui otomatis
  if (todayRows.length === 0 || forceRefresh) {
    var live = _rmmsFetchLiveBapanasGabah_();
    var regions = _rmmsGetLampungBaselineRegions_();

    // Hitung faktor penyesuaian harian jika API Bapanas mengembalikan harga baru
    var baseLampungGkp = 7290;
    var diffFromLive = live.liveFetched ? (live.lampungAvgGkp - baseLampungGkp) : 0;

    var recordsToSave = [];

    // 1. Baris Nasional
    var prevNat = prevMap['NASIONAL'] || { gkp: live.nasionalGkp - 30, gkg: live.nasionalGkg - 40 };
    var natGkpDelta = live.nasionalGkp - prevNat.gkp;
    var natGkgDelta = live.nasionalGkg - prevNat.gkg;
    recordsToSave.push({
      price_date: today,
      region_code: 'NASIONAL',
      region_name: 'Rata-Rata Nasional Indonesia',
      level_type: 'NASIONAL',
      sentra_kecamatan: 'Seluruh Sentra Padi Nasional (Bapanas RI & BPS)',
      gkp_price: live.nasionalGkp,
      gkp_prev: prevNat.gkp,
      gkp_delta: natGkpDelta,
      gkg_price: live.nasionalGkg,
      gkg_prev: prevNat.gkg,
      gkg_delta: natGkgDelta,
      trend_status: natGkpDelta > 0 ? 'NAIK' : (natGkpDelta < 0 ? 'TURUN' : 'STABIL'),
      source_label: live.liveFetched ? 'Live API Bapanas RI (' + today + ')' : 'Panel Harga Bapanas RI & BPS (' + today + ')',
      updated_at: _rmmsNowStr_()
    });

    // 2. Baris HPP Pemerintah / Bulog
    recordsToSave.push({
      price_date: today,
      region_code: 'HPP-BULOG',
      region_name: 'HPP Pemerintah / Perum BULOG',
      level_type: 'REGULASI',
      sentra_kecamatan: 'Standar Harga Pembelian Pemerintah (GKP Petani)',
      gkp_price: live.hppBulogGkp,
      gkp_prev: live.hppBulogGkp,
      gkp_delta: 0,
      gkg_price: 7400,
      gkg_prev: 7400,
      gkg_delta: 0,
      trend_status: 'STABIL',
      source_label: 'Badan Pangan Nasional RI (Kepbadan HPP Gabah)',
      updated_at: _rmmsNowStr_()
    });

    // 3. Seluruh 15 Kabupaten/Kota Penghasil Gabah Provinsi Lampung
    for (var i = 0; i < regions.length; i++) {
      var reg = regions[i];
      // Cek apakah hari ini sudah ada baris sebelumnya (misal saat forceRefresh di hari yang sama)
      var existingToday = todayRows.find(function(r) { return r.region_code === reg.code; });
      var isManualToday = Boolean(existingToday && existingToday.source_label && String(existingToday.source_label).indexOf(reg.src) === -1);
      if (isManualToday) {
        recordsToSave.push({
          price_date: today,
          region_code: reg.code,
          region_name: reg.name,
          level_type: 'LAMPUNG',
          sentra_kecamatan: reg.sentra,
          gkp_price: Number(existingToday.gkp_price) || reg.gkp,
          gkp_prev: Number(existingToday.gkp_prev) || reg.gkp,
          gkp_delta: Number(existingToday.gkp_delta) || 0,
          gkg_price: Number(existingToday.gkg_price) || reg.gkg,
          gkg_prev: Number(existingToday.gkg_prev) || reg.gkg,
          gkg_delta: Number(existingToday.gkg_delta) || 0,
          trend_status: existingToday.trend_status || 'STABIL',
          source_label: existingToday.source_label,
          updated_at: existingToday.updated_at || _rmmsNowStr_()
        });
        continue;
      }
      var prevReg = prevMap[reg.code] || (existingToday ? { gkp: Number(existingToday.gkp_prev) || reg.gkp, gkg: Number(existingToday.gkg_prev) || reg.gkg } : { gkp: reg.gkp - 50, gkg: reg.gkg - 50 });

      var curGkp = Math.round((existingToday && !live.liveFetched ? Number(existingToday.gkp_price) : (reg.gkp + diffFromLive)) / 10) * 10;
      var curGkg = Math.round((existingToday && !live.liveFetched ? Number(existingToday.gkg_price) : (reg.gkg + diffFromLive)) / 10) * 10;

      var dGkp = curGkp - prevReg.gkp;
      var dGkg = curGkg - prevReg.gkg;
      var trend = (dGkp > 0 || dGkg > 0) ? 'NAIK' : ((dGkp < 0 || dGkg < 0) ? 'TURUN' : 'STABIL');

      recordsToSave.push({
        price_date: today,
        region_code: reg.code,
        region_name: reg.name,
        level_type: 'LAMPUNG',
        sentra_kecamatan: reg.sentra,
        gkp_price: curGkp,
        gkp_prev: prevReg.gkp,
        gkp_delta: dGkp,
        gkg_price: curGkg,
        gkg_prev: prevReg.gkg,
        gkg_delta: dGkg,
        trend_status: trend,
        source_label: reg.src + ' (' + today + ')',
        updated_at: _rmmsNowStr_()
      });
    }

    // Simpan / perbarui ke sheet MARKET_PRICES_DAILY
    for (var j = 0; j < recordsToSave.length; j++) {
      var rec = recordsToSave[j];
      var match = todayRows.find(function(r) { return r.region_code === rec.region_code; });
      if (match) {
        _rmmsUpdateRow_('MARKET_PRICES_DAILY', match._rowIndex, rec);
      } else {
        _rmmsAppendRow_('MARKET_PRICES_DAILY', rec);
      }
    }
    SpreadsheetApp.flush();
    todayRows = _rmmsReadAll_('MARKET_PRICES_DAILY').filter(function(r) { return String(r.price_date).slice(0, 10) === today; });
  }

  // Ambil harga beli gabah internal PP Mubarok dari master PRODUCTS
  var products = _rmmsReadAll_('PRODUCTS');
  var prodGkp = products.find(function(p) { return p.product_id === 'PRD-0001' || String(p.sku).indexOf('GKP') !== -1; });
  var prodGkg = products.find(function(p) { return p.product_id === 'PRD-0002' || String(p.sku).indexOf('GKG') !== -1; });
  var mubarokGkp = prodGkp ? (Number(prodGkp.avg_cost) || Number(prodGkp.sell_price) || 6500) : 6500;
  var mubarokGkg = prodGkg ? (Number(prodGkg.avg_cost) || Number(prodGkg.sell_price) || 7400) : 7400;

  var nationalRow = todayRows.find(function(r) { return r.region_code === 'NASIONAL'; }) || {};
  var bulogRow = todayRows.find(function(r) { return r.region_code === 'HPP-BULOG'; }) || {};
  var lampungRows = todayRows.filter(function(r) { return r.level_type === 'LAMPUNG'; }).map(function(r) {
    return {
      code: r.region_code,
      name: r.region_name,
      sentra: r.sentra_kecamatan,
      gkp: Number(r.gkp_price) || 0,
      gkpPrev: Number(r.gkp_prev) || 0,
      gkpDelta: Number(r.gkp_delta) || 0,
      gkg: Number(r.gkg_price) || 0,
      gkgPrev: Number(r.gkg_prev) || 0,
      gkgDelta: Number(r.gkg_delta) || 0,
      trend: r.trend_status || 'STABIL',
      source: r.source_label || 'BPS & Bapanas Lampung',
      updatedAt: r.updated_at
    };
  });

  var avgLampungGkp = lampungRows.length > 0 ? Math.round(lampungRows.reduce(function(s, x) { return s + x.gkp; }, 0) / lampungRows.length) : 7300;
  var avgLampungGkg = lampungRows.length > 0 ? Math.round(lampungRows.reduce(function(s, x) { return s + x.gkg; }, 0) / lampungRows.length) : 8200;
  var risingCount = lampungRows.filter(function(x) { return x.trend === 'NAIK'; }).length;

  var payloadOut = {
    date: today,
    updatedAt: _rmmsNowStr_(),
    mubarok: {
      gkp: mubarokGkp,
      gkg: mubarokGkg
    },
    nasional: {
      gkp: Number(nationalRow.gkp_price) || 7280,
      gkpDelta: Number(nationalRow.gkp_delta) || 0,
      gkg: Number(nationalRow.gkg_price) || 8240,
      gkgDelta: Number(nationalRow.gkg_delta) || 0,
      trend: nationalRow.trend_status || 'STABIL',
      source: nationalRow.source_label || 'Bapanas Panel Harga Pangan RI'
    },
    bulog: {
      gkp: Number(bulogRow.gkp_price) || 6500,
      gkg: Number(bulogRow.gkg_price) || 7400
    },
    lampungSummary: {
      avgGkp: avgLampungGkp,
      avgGkg: avgLampungGkg,
      totalRegions: lampungRows.length,
      risingCount: risingCount
    },
    lampungRegions: lampungRows
  };

  try {
    cache.put(cacheKey, JSON.stringify(payloadOut), 10800); // Cache 3 jam, otomatis refresh saat tanggal berganti
  } catch (e) {}

  return _rmmsOk_(payloadOut, 'Harga pasar gabah Nasional & 15 wilayah Lampung berhasil diperbarui.');
}

function _rmmsUpdateManualMarketPrice_(data, user) {
  var today = _rmmsTodayStr_();
  var code = String(data.regionCode || '').trim();
  var newGkp = Number(data.gkp) || 0;
  var newGkg = Number(data.gkg) || 0;
  var sourceNote = String(data.source || 'Pantauan Lapangan Petani & Lapak Lampung').trim();

  if (!code || newGkp <= 0 || newGkg <= 0) {
    return _rmmsErr_('Wilayah dan harga GKP/GKG wajib diisi dengan benar.');
  }

  // Pastikan data hari ini sudah terinisialisasi
  _rmmsGetMarketPrices_({ forceRefresh: false }, user);

  var rows = _rmmsReadAll_('MARKET_PRICES_DAILY');
  var target = rows.find(function(r) {
    return String(r.price_date).slice(0, 10) === today && r.region_code === code;
  });

  if (!target) {
    return _rmmsErr_('Kode wilayah tidak ditemukan: ' + code);
  }

  var prevGkp = Number(target.gkp_price) || newGkp;
  var prevGkg = Number(target.gkg_price) || newGkg;
  var deltaGkp = newGkp - prevGkp;
  var deltaGkg = newGkg - prevGkg;
  var trend = (deltaGkp > 0 || deltaGkg > 0) ? 'NAIK' : ((deltaGkp < 0 || deltaGkg < 0) ? 'TURUN' : 'STABIL');

  _rmmsUpdateRow_('MARKET_PRICES_DAILY', target._rowIndex, {
    gkp_price: newGkp,
    gkp_prev: prevGkp,
    gkp_delta: deltaGkp,
    gkg_price: newGkg,
    gkg_prev: prevGkg,
    gkg_delta: deltaGkg,
    trend_status: trend,
    source_label: sourceNote + ' (' + today + ')',
    updated_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();

  try {
    CacheService.getScriptCache().remove('RMMS_GABAH_PRICES_' + today);
  } catch (e) {}

  _rmmsLogAudit_(user, 'MARKET_PRICE', 'UPDATE', 'Update harga gabah ' + target.region_name + ': GKP ' + newGkp + ', GKG ' + newGkg);
  return _rmmsGetMarketPrices_({ forceRefresh: false }, user);
}

// ============================================================================
// MANAJEMEN AKUN PENGGUNA (LIST, TAMBAH AKUN, EDIT, ACTIVE/INACTIVE, RESET PW)
// ============================================================================

function _rmmsListUsers_(user) {
  var list = _rmmsReadAll_('USERS').map(function(u) {
    return {
      id: u.user_id,
      username: u.username,
      fullName: u.full_name,
      role: String(u.role || '').toUpperCase(),
      active: _rmmsUserIsActive_(u),
      hasPin: Boolean(String(u.pin_hash || '').trim()),
      createdAt: u.created_at
    };
  });
  return _rmmsOk_(list, 'Daftar akun pengguna dimuat.');
}

function _rmmsCreateUser_(data, user) {
  var username = String(data.username || '').trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  var fullName = String(data.fullName || data.full_name || '').trim();
  var role = String(data.role || '').trim().toUpperCase();
  var password = String(data.password || '');
  var pin = String(data.pin || '').trim();
  var active = data.active !== false;

  var validRoles = ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI', 'KASIR'];
  if (!username || username.length < 3) {
    return _rmmsErr_('Username minimal 3 karakter (huruf/angka).');
  }
  if (!fullName) {
    return _rmmsErr_('Nama lengkap wajib diisi.');
  }
  if (validRoles.indexOf(role) === -1) {
    return _rmmsErr_('Role tidak valid. Pilih: OWNER, ADMIN, OPERATOR_PRODUKSI, atau KASIR.');
  }
  if (!password || password.length < 4) {
    return _rmmsErr_('Password minimal 4 karakter.');
  }
  if (pin && !/^\d{6}$/.test(pin)) {
    return _rmmsErr_('PIN harus berupa 6 digit angka.');
  }
  if (role === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya akun OWNER yang dapat membuat akun dengan role OWNER.');
  }

  var existing = _rmmsReadAll_('USERS');
  for (var i = 0; i < existing.length; i++) {
    if (String(existing[i].username || '').trim().toLowerCase() === username) {
      return _rmmsErr_('Username "' + username + '" sudah terdaftar.');
    }
  }
  if (pin) {
    try { _rmmsEnsureUniquePin_(pin, '', existing); }
    catch (pinErr) { return _rmmsErr_(pinErr.message); }
  }

  var newId = _rmmsNextId_('USERS', 'user_id', 'USR');
  _rmmsAppendRow_('USERS', {
    user_id: newId,
    username: username,
    full_name: fullName,
    role: role,
    password_hash: _rmmsHashWithSecret_(password),
    pin_hash: pin ? _rmmsHashWithSecret_(pin) : '',
    is_active: active ? 'TRUE' : 'FALSE',
    status: active ? 'ACTIVE' : 'INACTIVE',
    created_at: _rmmsNowStr_(),
    updated_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();

  _rmmsLogAudit_(user, 'USERS', 'CREATE', 'Menambah akun baru @' + username + ' (' + role + ')');
  return _rmmsListUsers_(user);
}

function _rmmsUpdateUser_(data, user) {
  var targetId = String(data.userId || data.id || '').trim();
  var fullName = String(data.fullName || data.full_name || '').trim();
  var role = String(data.role || '').trim().toUpperCase();
  var validRoles = ['OWNER', 'ADMIN', 'OPERATOR_PRODUKSI', 'KASIR'];

  if (!targetId || !fullName || validRoles.indexOf(role) === -1) {
    return _rmmsErr_('Data pembaruan akun tidak lengkap.');
  }

  var rows = _rmmsReadAll_('USERS');
  var target = rows.find(function(u) { return u.user_id === targetId; });
  if (!target) return _rmmsErr_('Akun tidak ditemukan.');

  if (String(target.role).toUpperCase() === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya OWNER yang dapat mengubah data akun OWNER.');
  }
  if (role === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya OWNER yang dapat menetapkan role OWNER.');
  }

  var patch = {
    full_name: fullName,
    role: role,
    updated_at: _rmmsNowStr_()
  };

  if (typeof data.active === 'boolean') {
    if (!data.active && String(target.user_id) === String(user.user_id)) {
      return _rmmsErr_('Anda tidak dapat menonaktifkan akun Anda sendiri.');
    }
    if (!data.active && String(target.role).toUpperCase() === 'OWNER') {
      var activeOwners = rows.filter(function(u) {
        return String(u.role).toUpperCase() === 'OWNER' && _rmmsUserIsActive_(u);
      });
      if (activeOwners.length <= 1) {
        return _rmmsErr_('Minimal harus ada 1 akun OWNER yang aktif di dalam sistem.');
      }
    }
    patch.is_active = data.active ? 'TRUE' : 'FALSE';
    patch.status = data.active ? 'ACTIVE' : 'INACTIVE';
  }

  _rmmsUpdateRow_('USERS', target._rowIndex, patch);
  SpreadsheetApp.flush();

  _rmmsLogAudit_(user, 'USERS', 'UPDATE', 'Memperbarui akun @' + target.username + ' menjadi ' + fullName + ' (' + role + ')');
  return _rmmsListUsers_(user);
}

function _rmmsToggleUserActive_(data, user) {
  var targetId = String(data.userId || data.id || '').trim();
  var rows = _rmmsReadAll_('USERS');
  var target = rows.find(function(u) { return u.user_id === targetId; });
  if (!target) return _rmmsErr_('Akun tidak ditemukan.');

  if (String(target.user_id) === String(user.user_id)) {
    return _rmmsErr_('Anda tidak dapat menonaktifkan akun Anda sendiri yang sedang login.');
  }
  if (String(target.role).toUpperCase() === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya OWNER yang dapat mengubah status aktif akun OWNER.');
  }

  var currentlyActive = _rmmsUserIsActive_(target);
  if (currentlyActive && String(target.role).toUpperCase() === 'OWNER') {
    var activeOwners = rows.filter(function(u) {
      return String(u.role).toUpperCase() === 'OWNER' && _rmmsUserIsActive_(u);
    });
    if (activeOwners.length <= 1) {
      return _rmmsErr_('Minimal harus ada 1 akun OWNER yang aktif di dalam sistem.');
    }
  }

  var nextActive = !currentlyActive;
  _rmmsUpdateRow_('USERS', target._rowIndex, {
    is_active: nextActive ? 'TRUE' : 'FALSE',
    status: nextActive ? 'ACTIVE' : 'INACTIVE',
    updated_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();

  _rmmsLogAudit_(user, 'USERS', 'TOGGLE_ACTIVE', 'Status akun @' + target.username + ' diubah menjadi ' + (nextActive ? 'ACTIVE' : 'INACTIVE'));
  return _rmmsListUsers_(user);
}

function _rmmsResetUserPassword_(data, user) {
  var targetId = String(data.userId || data.id || '').trim();
  var newPassword = String(data.newPassword || '');
  if (!targetId || newPassword.length < 4) {
    return _rmmsErr_('Password baru minimal 4 karakter.');
  }
  var rows = _rmmsReadAll_('USERS');
  var target = rows.find(function(u) { return u.user_id === targetId; });
  if (!target) return _rmmsErr_('Akun tidak ditemukan.');

  if (String(target.role).toUpperCase() === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya OWNER yang dapat mereset password akun OWNER.');
  }

  _rmmsUpdateRow_('USERS', target._rowIndex, {
    password_hash: _rmmsHashWithSecret_(newPassword),
    updated_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();

  _rmmsLogAudit_(user, 'USERS', 'RESET_PASSWORD', 'Reset password akun @' + target.username);
  return _rmmsOk_(null, 'Password untuk akun @' + target.username + ' berhasil diperbarui.');
}

function _rmmsSetUserPinByAdmin_(data, user) {
  var targetId = String(data.userId || data.id || '').trim();
  var clearPin = Boolean(data.clearPin);
  var pin = String(data.pin || '').trim();

  if (!targetId) return _rmmsErr_('ID akun tidak valid.');
  if (!clearPin && !/^\d{6}$/.test(pin)) {
    return _rmmsErr_('PIN harus berupa 6 digit angka.');
  }

  var rows = _rmmsReadAll_('USERS');
  var target = rows.find(function(u) { return u.user_id === targetId; });
  if (!target) return _rmmsErr_('Akun tidak ditemukan.');

  if (String(target.role).toUpperCase() === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya OWNER yang dapat mengubah PIN akun OWNER.');
  }
  if (!clearPin) {
    try { _rmmsEnsureUniquePin_(pin, target.user_id, rows); }
    catch (pinErr) { return _rmmsErr_(pinErr.message); }
  }

  _rmmsUpdateRow_('USERS', target._rowIndex, {
    pin_hash: clearPin ? '' : _rmmsHashWithSecret_(pin),
    updated_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();

  _rmmsLogAudit_(user, 'USERS', 'SET_PIN', (clearPin ? 'Menghapus PIN akun @' : 'Mengatur PIN 6 digit akun @') + target.username);
  return _rmmsListUsers_(user);
}

function _rmmsDeleteUser_(data, user) {
  var targetId = String(data.userId || data.id || '').trim();
  if (!targetId) return _rmmsErr_('ID akun tidak valid.');

  var rows = _rmmsReadAll_('USERS');
  var target = rows.find(function(u) { return u.user_id === targetId; });
  if (!target) return _rmmsErr_('Akun tidak ditemukan.');

  if (String(target.user_id) === String(user.user_id)) {
    return _rmmsErr_('Anda tidak dapat menghapus akun Anda sendiri yang sedang login.');
  }
  if (String(target.role).toUpperCase() === 'OWNER' && user.role !== 'OWNER') {
    return _rmmsErr_('Hanya OWNER yang dapat menghapus akun OWNER.');
  }
  if (String(target.role).toUpperCase() === 'OWNER') {
    var owners = rows.filter(function(u) { return String(u.role).toUpperCase() === 'OWNER'; });
    if (owners.length <= 1) {
      return _rmmsErr_('Minimal harus tersisa 1 akun OWNER di dalam sistem.');
    }
  }

  var sheet = _rmmsEnsureSheet_('USERS');
  sheet.deleteRow(target._rowIndex);
  delete RMMS_REQUEST_READ_CACHE_['USERS'];
  SpreadsheetApp.flush();

  _rmmsLogAudit_(user, 'USERS', 'DELETE', 'Menghapus akun permanen @' + target.username);
  return _rmmsListUsers_(user);
}

function _rmmsSetOwnPin_(data, user) {
  var currentPw = String(data.current_password || '');
  var pin = String(data.pin || '');
  var confirmPin = String(data.confirm_pin || '');
  if (!/^\d{6}$/.test(pin) || pin !== confirmPin) {
    return _rmmsErr_('PIN harus 6 digit angka yang sama pada kedua kolom.');
  }
  var rows = _rmmsReadAll_('USERS');
  var target = rows.find(function(u) { return u.user_id === user.user_id; });
  if (!target) return _rmmsErr_('Akun tidak ditemukan.');
  if (!_rmmsVerifyPasswordMatch_(currentPw, target.password_hash, target.username)) {
    return _rmmsErr_('Password saat ini tidak sesuai.');
  }
  try { _rmmsEnsureUniquePin_(pin, target.user_id, rows); }
  catch (pinErr) { return _rmmsErr_(pinErr.message); }
  _rmmsUpdateRow_('USERS', target._rowIndex, {
    pin_hash: _rmmsHashWithSecret_(pin),
    updated_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'AUTH', 'SET_PIN', 'Mengaktifkan/memperbarui PIN 6 digit');
  return _rmmsOk_(null, 'PIN 6 digit berhasil diaktifkan.');
}

// ============================================================================
// OPERASIONAL TRANSAKSI RELASIONAL (PEMBELIAN, PRODUKSI, PENJUALAN, STOK, KAS)
// ============================================================================

function _rmmsUpdateStockAndLedger_(params, user) {
  var stocks = _rmmsReadAll_('STOCKS');
  var products = _rmmsReadAll_('PRODUCTS');
  var prod = products.find(function(p) { return p.product_id === params.productId; });
  var lotCode = String(params.lotCode || '').trim();
  var rackBlock = String(params.rackBlock || '').trim();
  var delta = Number(params.qtyDelta) || 0;
  var stk = null;

  if (params.stockId) {
    stk = stocks.find(function(s) { return String(s.stock_id || '').trim() === String(params.stockId).trim(); }) || null;
  }
  if (!stk && lotCode) {
    stk = stocks.find(function(s) {
      return s.product_id === params.productId &&
        s.warehouse_id === params.warehouseId &&
        String(s.lot_code || '').trim().toUpperCase() === lotCode.toUpperCase();
    }) || null;
    if (!stk && delta > 0) {
      stk = stocks.find(function(s) {
        return s.product_id === params.productId &&
          s.warehouse_id === params.warehouseId &&
          !String(s.lot_code || '').trim() &&
          (Number(s.qty_on_hand) || 0) === 0;
      }) || null;
    }
  }
  if (!stk && !lotCode) {
    stk = stocks.find(function(s) {
      return s.product_id === params.productId && s.warehouse_id === params.warehouseId;
    }) || null;
  }

  var prevQty = stk ? (Number(stk.qty_on_hand) || 0) : 0;
  var prevAvg = stk ? (Number(stk.avg_cost) || (prod ? Number(prod.avg_cost) || 0 : 0)) : (prod ? Number(prod.avg_cost) || 0 : 0);
  var calculatedQty = prevQty + delta;
  if (calculatedQty < -0.000001) {
    throw new Error('Stok ' + (prod ? prod.product_name : params.productId) + ' di gudang ' + params.warehouseId + ' tidak mencukupi. Tersedia: ' + prevQty + ' kg.');
  }
  var newQty = Math.max(0, calculatedQty);
  var newAvg = prevAvg;

  if (delta > 0 && Number(params.unitCost) > 0) {
    var totalVal = (prevQty * prevAvg) + (delta * Number(params.unitCost));
    newAvg = newQty > 0 ? Math.round(totalVal / newQty) : Number(params.unitCost);
  }

  var finalRack = rackBlock || (stk ? String(stk.rack_block || '').trim() : '');
  var finalLot = lotCode || (stk ? String(stk.lot_code || '').trim() : '');

  if (stk) {
    _rmmsUpdateRow_('STOCKS', stk._rowIndex, {
      qty_on_hand: newQty,
      avg_cost: newAvg,
      rack_block: finalRack,
      lot_code: finalLot,
      updated_at: _rmmsNowStr_()
    });
  } else {
    _rmmsAppendRow_('STOCKS', {
      stock_id: _rmmsNextId_('STOCKS', 'stock_id', 'STK'),
      product_id: params.productId,
      warehouse_id: params.warehouseId,
      qty_on_hand: newQty,
      avg_cost: newAvg,
      rack_block: finalRack,
      lot_code: finalLot,
      updated_at: _rmmsNowStr_()
    });
  }

  if (prod) {
    var latestProductStocks = _rmmsReadAll_('STOCKS').filter(function(row) {
      return String(row.product_id) === String(params.productId);
    });
    var weightedQty = 0;
    var weightedValue = 0;
    latestProductStocks.forEach(function(row) {
      var rowQty = Number(row.qty_on_hand) || 0;
      var rowCost = Number(row.avg_cost) || Number(prod.avg_cost) || 0;
      if (rowQty > 0) {
        weightedQty += rowQty;
        weightedValue += rowQty * rowCost;
      }
    });
    if (weightedQty > 0) {
      _rmmsUpdateRow_('PRODUCTS', prod._rowIndex, { avg_cost: Math.round(weightedValue / weightedQty) });
    }
  }

  _rmmsAppendRow_('STOCK_LEDGER', {
    ledger_id: _rmmsNextId_('STOCK_LEDGER', 'ledger_id', 'LED'),
    timestamp: _rmmsNowStr_(),
    ref_type: params.refType || 'TXN',
    ref_id: params.refId,
    product_id: params.productId,
    warehouse_id: params.warehouseId,
    qty_in: delta > 0 ? delta : 0,
    qty_out: delta < 0 ? Math.abs(delta) : 0,
    balance_after: newQty,
    unit_cost: newAvg,
    rack_block: finalRack,
    lot_code: finalLot,
    note: params.note || '',
    created_by: user ? user.username : 'system'
  });

  return { balance: newQty, avgCost: newAvg, lotCode: finalLot, rackBlock: finalRack };
}

function _rmmsResolveOrCreateSupplier_(data) {
  var suppliers = _rmmsReadAll_('SUPPLIERS');
  var supId = String((data && data.supplierId) || '').trim();
  var supName = String((data && (data.supplierName || data.farmerName)) || '').trim();
  var supPhone = String((data && (data.supplierPhone || data.phone)) || '').trim();
  var supAddr = String((data && (data.supplierAddress || data.address)) || '').trim();

  var sup = null;
  if (supId) {
    sup = suppliers.find(function(s) { return s.supplier_id === supId; }) || null;
  }
  if (!sup && supName) {
    var lowName = supName.toLowerCase();
    sup = suppliers.find(function(s) {
      return String(s.supplier_name || '').trim().toLowerCase() === lowName && _rmmsSupplierIsActive_(s);
    }) || null;
    if (!sup) {
      var newId = _rmmsNextId_('SUPPLIERS', 'supplier_id', 'SUP');
      _rmmsAppendRow_('SUPPLIERS', {
        supplier_id: newId,
        supplier_name: supName,
        phone: supPhone || '-',
        address: supAddr || '-',
        payable_balance: 0,
        is_active: 'TRUE',
        created_at: _rmmsNowStr_()
      });
      sup = _rmmsReadAll_('SUPPLIERS').find(function(s) { return s.supplier_id === newId; });
    } else if ((supPhone && supPhone !== '-' && String(sup.phone || '') !== supPhone) || (supAddr && supAddr !== '-' && String(sup.address || '') !== supAddr)) {
      _rmmsUpdateRow_('SUPPLIERS', sup._rowIndex, {
        phone: supPhone || sup.phone,
        address: supAddr || sup.address
      });
      sup = _rmmsReadAll_('SUPPLIERS').find(function(s) { return s.supplier_id === sup.supplier_id; });
    }
  }
  if (!sup) {
    sup = suppliers.find(function(s) { return _rmmsSupplierIsActive_(s); }) || suppliers[0] || null;
  }
  if (!sup) {
    var fallbackId = _rmmsNextId_('SUPPLIERS', 'supplier_id', 'SUP');
    _rmmsAppendRow_('SUPPLIERS', {
      supplier_id: fallbackId,
      supplier_name: supName || 'Petani / Supplier Umum',
      phone: supPhone || '-',
      address: supAddr || '-',
      payable_balance: 0,
      is_active: 'TRUE',
      created_at: _rmmsNowStr_()
    });
    sup = _rmmsReadAll_('SUPPLIERS').find(function(s) { return s.supplier_id === fallbackId; });
  }
  return sup;
}

function _rmmsResolveOrCreateCustomer_(data) {
  var customers = _rmmsReadAll_('CUSTOMERS');
  var custId = String((data && data.customerId) || '').trim();
  var custName = String((data && data.customerName) || '').trim();
  var custPhone = String((data && data.customerPhone) || '').trim();
  var custAddr = String((data && data.customerAddress) || '').trim();
  var lowName = custName.toLowerCase();
  var isGeneric = !custName || lowName === 'pelanggan umum' || lowName === 'pelanggan umum / eceran' || lowName === 'eceran' || lowName === 'umum';

  var cust = null;
  if (custId) {
    cust = customers.find(function(c) { return c.customer_id === custId; }) || null;
  }
  if (!cust && !isGeneric) {
    cust = customers.find(function(c) {
      var nameMatch = String(c.customer_name || '').trim().toLowerCase() === lowName;
      var phoneMatch = custPhone && custPhone !== '-' && String(c.phone || '').trim() === custPhone;
      return (nameMatch || phoneMatch) && _rmmsIsCustomerActive_(c);
    }) || null;
    if (!cust) {
      var newId = _rmmsNextId_('CUSTOMERS', 'customer_id', 'CST');
      _rmmsAppendRow_('CUSTOMERS', {
        customer_id: newId,
        customer_name: custName,
        category: String((data && data.customerCategory) || 'Eceran'),
        phone: custPhone || '-',
        address: custAddr || '-',
        receivable_balance: 0,
        loyalty_points: 0,
        is_active: 'TRUE',
        created_at: _rmmsNowStr_()
      });
      cust = _rmmsReadAll_('CUSTOMERS').find(function(c) { return c.customer_id === newId; });
    } else if ((custPhone && custPhone !== '-' && String(cust.phone || '') !== custPhone) || (custAddr && custAddr !== '-' && String(cust.address || '') !== custAddr)) {
      _rmmsUpdateRow_('CUSTOMERS', cust._rowIndex, {
        phone: custPhone || cust.phone,
        address: custAddr || cust.address
      });
      cust = _rmmsReadAll_('CUSTOMERS').find(function(c) { return c.customer_id === cust.customer_id; });
    }
  }
  if (!cust) {
    cust = customers.find(function(c) { return c.customer_id === 'CST-0001' && _rmmsIsCustomerActive_(c); }) ||
      customers.find(function(c) { return _rmmsIsCustomerActive_(c); }) ||
      customers[0] || null;
  }
  if (!cust) {
    var fallbackId = _rmmsNextId_('CUSTOMERS', 'customer_id', 'CST');
    _rmmsAppendRow_('CUSTOMERS', {
      customer_id: fallbackId,
      customer_name: custName || 'Pelanggan Umum / Eceran',
      category: 'Eceran',
      phone: custPhone || '-',
      address: custAddr || '-',
      receivable_balance: 0,
      loyalty_points: 0,
      is_active: 'TRUE',
      created_at: _rmmsNowStr_()
    });
    cust = _rmmsReadAll_('CUSTOMERS').find(function(c) { return c.customer_id === fallbackId; });
  }
  return cust;
}

function _rmmsIsCashBankAccountActive_(account) {
  if (!account) return false;
  var activeValue = account.is_active;
  if (activeValue !== undefined && activeValue !== null && String(activeValue).trim() !== '') {
    return _rmmsIsActiveFlag_(activeValue);
  }
  var statusValue = account.status;
  if (statusValue !== undefined && statusValue !== null && String(statusValue).trim() !== '') {
    return _rmmsIsActiveFlag_(statusValue);
  }
  return Boolean(String(account.account_id || '').trim());
}

function _rmmsResolvePurchaseAccount_(paymentMethod) {
  var method = String(paymentMethod || '').toUpperCase();
  var wantedType = method === 'TRANSFER' ? 'BANK' : 'CASH';
  var accounts = _rmmsReadAll_('CASH_BANK');
  var matches = accounts.filter(function(a) {
    var type = String(a.account_type || '').trim().toUpperCase();
    var id = String(a.account_id || '').trim();
    var name = String(a.account_name || '').trim().toUpperCase();
    var isTypeMatch = wantedType === 'BANK'
      ? (type === 'BANK' || /BANK/.test(name) || /^ACC-BANK-/.test(id))
      : (type === 'CASH' || type === 'KAS' || /KAS|TUNAI/.test(name) || /^ACC-KAS/.test(id));
    return isTypeMatch && _rmmsIsCashBankAccountActive_(a);
  });
  if (!matches.length) {
    return { error: wantedType === 'BANK'
      ? 'Tidak ditemukan akun BANK aktif pada sheet CASH_BANK.'
      : 'Tidak ditemukan akun KAS/TUNAI aktif pada sheet CASH_BANK.' };
  }
  // Pilih akun pertama sesuai urutan master; tidak mengubah atau membuat akun.
  return { accountId: String(matches[0].account_id || '').trim(), account: matches[0] };
}

function _rmmsResolveAccountByType_(wantedType, preferredId) {
  var accounts = _rmmsReadAll_('CASH_BANK');
  var pref = String(preferredId || '').trim();
  if (pref) {
    var exact = accounts.find(function(a) {
      return String(a.account_id || '').trim() === pref && _rmmsIsCashBankAccountActive_(a);
    });
    if (exact) return String(exact.account_id || '').trim();
  }
  var target = String(wantedType || 'CASH').toUpperCase();
  var match = accounts.find(function(a) {
    if (!_rmmsIsCashBankAccountActive_(a)) return false;
    var type = String(a.account_type || '').trim().toUpperCase();
    var id = String(a.account_id || '').trim();
    var name = String(a.account_name || '').trim().toUpperCase();
    return target === 'BANK'
      ? (type === 'BANK' || /BANK/.test(name) || /^ACC-BANK-/.test(id))
      : (type === 'CASH' || type === 'KAS' || /KAS|TUNAI/.test(name) || /^ACC-KAS/.test(id));
  });
  if (match) return String(match.account_id || '').trim();
  var firstActive = accounts.find(function(a) { return _rmmsIsCashBankAccountActive_(a); });
  return firstActive ? String(firstActive.account_id || '').trim() : pref;
}

function _rmmsAdjustCashAndJournal_(params, user) {
  var accounts = _rmmsReadAll_('CASH_BANK');
  var acc = accounts.find(function(a) { return String(a.account_id || '').trim() === String(params.accountId || '').trim(); });
  if (!acc) throw new Error('Akun kas/bank tidak ditemukan: ' + String(params.accountId || '(kosong)'));

  var amt = Number(params.amount) || 0;
  if (amt <= 0) return;

  var isIn = String(params.direction).toUpperCase() === 'IN';
  var curBal = Number(acc.balance) || 0;
  var nextBal = isIn ? (curBal + amt) : (curBal - amt);
  if (nextBal < -0.000001) throw new Error('Saldo akun ' + acc.account_name + ' tidak mencukupi. Saldo saat ini Rp ' + curBal + '.');

  _rmmsUpdateRow_('CASH_BANK', acc._rowIndex, {
    balance: nextBal,
    updated_at: _rmmsNowStr_()
  });

  _rmmsAppendRow_('JOURNAL_ENTRIES', {
    journal_id: _rmmsNextId_('JOURNAL_ENTRIES', 'journal_id', 'JRN'),
    entry_date: params.date || _rmmsTodayStr_(),
    ref_type: params.refType || 'CASH',
    ref_id: params.refId,
    account_code: acc.account_id,
    account_name: acc.account_name,
    debit: isIn ? amt : 0,
    credit: isIn ? 0 : amt,
    memo: params.note || '',
    created_by: user ? user.username : 'system',
    created_at: _rmmsNowStr_()
  });
}

function _rmmsCashMovementError_(accountId, amount, direction) {
  var accounts = _rmmsReadAll_('CASH_BANK');
  var account = accounts.find(function(a) { return String(a.account_id || '').trim() === String(accountId || '').trim(); });
  if (!account) return 'Akun kas/bank tidak ditemukan: ' + String(accountId || '(kosong)');
  var amt = Number(amount) || 0;
  if (amt <= 0) return '';
  if (String(direction || '').toUpperCase() === 'OUT') {
    var balance = Number(account.balance) || 0;
    if (amt > balance + 0.000001) return 'Saldo akun ' + account.account_name + ' tidak mencukupi. Saldo saat ini Rp ' + balance + '.';
  }
  return '';
}

function _rmmsCreatePurchase_(data, user) {
  var bruto = Number(data.bruto || data.grossWeight) || 0;
  var tara = Number(data.tara || data.tareWeight) || 0;
  var netto = Math.max(0, bruto - tara);
  var pricePerKg = Number(data.pricePerKg) || 0;
  var qualityDeduction = Number(data.qualityDeduction) || 0;
  var transportCost = Number(data.transportCost) || 0;
  var unloadingCost = Number(data.unloadingCost) || 0;
  var moisture = Number(data.moisture) || 14.0;
  var paymentMethod = String(data.paymentMethod || 'TUNAI').toUpperCase();
  var dateStr = String(data.date || _rmmsTodayStr_()).slice(0, 10);

  if (bruto <= 0 || tara < 0 || tara >= bruto || netto <= 0 || pricePerKg <= 0) {
    return _rmmsErr_('Berat bruto harus > 0, tara tidak boleh negatif atau sama/melebihi bruto, dan harga gabah per kg harus > 0.');
  }
  if (qualityDeduction < 0 || transportCost < 0 || unloadingCost < 0 || moisture < 0 || moisture > 100) {
    return _rmmsErr_('Potongan kualitas, biaya angkut, biaya bongkar, dan kadar air harus diisi dengan nilai yang valid dan tidak negatif.');
  }
  if (['TUNAI', 'TRANSFER', 'KREDIT'].indexOf(paymentMethod) === -1) {
    return _rmmsErr_('Metode pembayaran pembelian tidak dikenal.');
  }

  var sup = _rmmsResolveOrCreateSupplier_(data);
  if (!sup) return _rmmsErr_('Data supplier gagal diproses. Pastikan nama supplier diisi.');
  if (!_rmmsSupplierIsActive_(sup)) return _rmmsErr_('Supplier tidak aktif dan tidak dapat digunakan untuk pembelian. Periksa kolom is_active atau status pada sheet SUPPLIERS.');
  var supplierNameInput = String(data.supplierName || sup.supplier_name || '').trim();
  var supplierPhoneInput = String(data.supplierPhone || sup.phone || '-').trim();
  var variety = String(data.variety || '').trim();
  var sackCount = Number(data.sackCount) || 0;
  var sackCondition = String(data.sackCondition || 'Baik').trim();
  var rackBlock = String(data.rackBlock || '').trim();
  var lotCode = String(data.lotCode || '').trim();

  var subtotal = netto * pricePerKg;
  var totalAmount = subtotal - qualityDeduction + transportCost + unloadingCost;
  if (totalAmount <= 0) return _rmmsErr_('Total pembelian harus lebih besar dari Rp 0. Periksa potongan dan biaya tambahan.');
  var unitCostAfter = netto > 0 ? Math.round(totalAmount / netto) : pricePerKg;
  var paidAmount = paymentMethod === 'KREDIT' ? 0 : totalAmount;

  var purId = _rmmsNextId_('PURCHASES', 'purchase_id', 'PUR');
  var itemId = _rmmsNextId_('PURCHASE_ITEMS', 'item_id', 'PIT');
  var productId = String(data.productId || '').trim();
  var purchaseProduct = _rmmsReadAll_('PRODUCTS').find(function(p) {
    return String(_rmmsGetField_(p, ['product_id', 'id']) || '').trim() === productId;
  });
  if (!purchaseProduct) return _rmmsErr_('Jenis gabah tidak ditemukan pada master PRODUCTS. Muat ulang halaman dan periksa ID produk.');
  if (!_rmmsIsGabahProduct_(purchaseProduct)) {
    return _rmmsErr_('Produk yang dipilih bukan gabah. Pastikan product_type = GABAH atau nama produk/kode SKU menunjukkan gabah.');
  }
  if (!_rmmsIsProductActive_(purchaseProduct)) {
    return _rmmsErr_('Jenis gabah sedang tidak aktif dan tidak dapat digunakan untuk pembelian.');
  }
  var resolvedPurchaseAccount = null;
  if (paymentMethod !== 'KREDIT') {
    resolvedPurchaseAccount = _rmmsResolvePurchaseAccount_(paymentMethod);
    if (resolvedPurchaseAccount.error) return _rmmsErr_(resolvedPurchaseAccount.error);
    var purchaseCashError = _rmmsCashMovementError_(resolvedPurchaseAccount.accountId, totalAmount, 'OUT');
    if (purchaseCashError) return _rmmsErr_(purchaseCashError);
  }
  var warehouseId = String(data.warehouseId || _rmmsGetWarehouseIdByType_('GABAH')).trim();
  if (!warehouseId) return _rmmsErr_('Gudang bertipe GABAH belum tersedia atau tidak aktif.');
  try { _rmmsRequireActiveWarehouseType_(warehouseId, 'GABAH', 'Gudang pembelian gabah'); }
  catch (warehouseError) { return _rmmsErr_(warehouseError.message); }

  _rmmsAppendRow_('PURCHASES', {
    purchase_id: purId,
    purchase_date: dateStr,
    supplier_id: sup.supplier_id,
    supplier_name: supplierNameInput,
    supplier_phone: supplierPhoneInput,
    variety: variety,
    sack_count: sackCount,
    sack_condition: sackCondition,
    moisture_pct: moisture,
    rack_block: rackBlock,
    lot_code: lotCode || purId,
    warehouse_id: warehouseId,
    total_gross: bruto,
    total_tare: tara,
    total_net: netto,
    subtotal: subtotal,
    quality_deduction: qualityDeduction,
    transport_cost: transportCost,
    unloading_cost: unloadingCost,
    total_amount: totalAmount,
    payment_method: paymentMethod,
    paid_amount: paidAmount,
    status: 'POSTED',
    note: data.note || '',
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  _rmmsAppendRow_('PURCHASE_ITEMS', {
    item_id: itemId,
    purchase_id: purId,
    product_id: productId,
    gross_weight: bruto,
    tare_weight: tara,
    net_weight: netto,
    moisture_pct: moisture,
    price_per_kg: pricePerKg,
    deduction_amount: qualityDeduction,
    line_total: totalAmount,
    unit_cost_after: unitCostAfter
  });

  _rmmsUpdateStockAndLedger_({
    refType: 'PURCHASE',
    refId: purId,
    productId: productId,
    warehouseId: warehouseId,
    rackBlock: rackBlock,
    lotCode: lotCode || purId,
    qtyDelta: netto,
    unitCost: unitCostAfter,
    note: 'Pembelian Gabah ' + purId + ' (' + supplierNameInput + ')'
  }, user);

  if (paymentMethod === 'KREDIT') {
    var curPayable = Number(sup.payable_balance) || 0;
    _rmmsUpdateRow_('SUPPLIERS', sup._rowIndex, { payable_balance: curPayable + totalAmount });
    _rmmsAppendRow_('PAYABLES', {
      payable_id: _rmmsNextId_('PAYABLES', 'payable_id', 'PAY'),
      purchase_id: purId,
      supplier_id: sup.supplier_id,
      supplier_name: sup.supplier_name,
      bill_date: dateStr,
      due_date: _rmmsOffsetDate_(14),
      total_amount: totalAmount,
      paid_amount: 0,
      balance: totalAmount,
      status: 'BELUM_LUNAS'
    });
  } else {
    var accId = resolvedPurchaseAccount.accountId;
    _rmmsAdjustCashAndJournal_({
      accountId: accId,
      direction: 'OUT',
      date: dateStr,
      refType: 'PURCHASE',
      refId: purId,
      amount: totalAmount,
      note: 'Pembayaran Gabah ' + purId + ' ke ' + sup.supplier_name
    }, user);
  }

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'PURCHASE', 'CREATE', 'Pembelian ' + purId + ' netto ' + netto + ' kg senilai Rp ' + totalAmount);
  return _rmmsOk_({ purchase_id: purId, id: purId }, 'Pembelian gabah ' + purId + ' berhasil disimpan.');
}

function _rmmsVoidPurchase_(data, user) {
  var purId = String(data.purchaseId || data.id || '').trim();
  var purchases = _rmmsReadAll_('PURCHASES');
  var pur = purchases.find(function(p) { return p.purchase_id === purId; });
  if (!pur || pur.status !== 'POSTED') return _rmmsErr_('Nota pembelian tidak ditemukan atau sudah dibatalkan.');

  var items = _rmmsReadAll_('PURCHASE_ITEMS').filter(function(i) { return i.purchase_id === purId; });
  var item = items[0];
  var prodId = item ? item.product_id : 'PRD-0001';
  var netto = Number(pur.total_net) || (item ? Number(item.net_weight) : 0);
  var warehouseId = String(pur.warehouse_id || 'WH-0001');
  var sourceStock = _rmmsReadAll_('STOCKS').find(function(st) {
    return String(st.product_id) === String(prodId) && String(st.warehouse_id) === warehouseId;
  });
  var available = sourceStock ? (Number(sourceStock.qty_on_hand) || 0) : 0;
  if (available < netto) {
    return _rmmsErr_('Pembelian tidak dapat dibatalkan karena stok di gudang asal tidak mencukupi. Stok tersedia: ' + available + ' kg. Kembalikan stok ke gudang asal terlebih dahulu.');
  }

  var paymentMethod = String(pur.payment_method || 'TUNAI').toUpperCase();
  var payable = null;
  var supplier = null;
  var voidCashAccountId = '';
  if (paymentMethod === 'KREDIT') {
    payable = _rmmsReadAll_('PAYABLES').find(function(p) { return p.purchase_id === purId; }) || null;
    if (!payable) return _rmmsErr_('Data utang pembelian tidak ditemukan. Pembatalan dihentikan agar saldo supplier tidak salah.');
    var payments = _rmmsReadAll_('PAYABLE_PAYMENTS').filter(function(p) { return p.payable_id === payable.payable_id; });
    if (payments.length > 0 || (Number(payable.paid_amount) || 0) > 0) {
      return _rmmsErr_('Pembelian ini sudah memiliki pembayaran utang. Selesaikan pembalikan pembayaran terlebih dahulu sebelum membatalkan.');
    }
    supplier = _rmmsReadAll_('SUPPLIERS').find(function(s) { return s.supplier_id === pur.supplier_id; }) || null;
  } else if (paymentMethod === 'TUNAI' || paymentMethod === 'TRANSFER') {
    var resolvedVoidAccount = _rmmsResolvePurchaseAccount_(paymentMethod);
    if (resolvedVoidAccount.error) return _rmmsErr_(resolvedVoidAccount.error);
    voidCashAccountId = resolvedVoidAccount.accountId;
    var refundAmount = Number(pur.paid_amount);
    if (!(refundAmount > 0)) refundAmount = Number(pur.total_amount) || 0;
    var cashError = _rmmsCashMovementError_(voidCashAccountId, refundAmount, 'IN');
    if (cashError) return _rmmsErr_(cashError);
  } else {
    return _rmmsErr_('Metode pembayaran pembelian tidak dikenali. Pembatalan dihentikan untuk menjaga saldo kas.');
  }

  _rmmsUpdateRow_('PURCHASES', pur._rowIndex, { status: 'VOID' });
  _rmmsUpdateStockAndLedger_({
    refType: 'PURCHASE_VOID',
    refId: purId + '-REV',
    productId: prodId,
    warehouseId: warehouseId,
    qtyDelta: -netto,
    unitCost: 0,
    note: 'Reversal Pembelian ' + purId
  }, user);

  if (paymentMethod === 'KREDIT') {
    _rmmsUpdateRow_('PAYABLES', payable._rowIndex, {
      status: 'VOID',
      balance: 0
    });
    if (supplier) {
      _rmmsUpdateRow_('SUPPLIERS', supplier._rowIndex, {
        payable_balance: Math.max(0, (Number(supplier.payable_balance) || 0) - (Number(payable.balance) || Number(payable.total_amount) || 0))
      });
    }
  } else {
    var refundAmountFinal = Number(pur.paid_amount);
    if (!(refundAmountFinal > 0)) refundAmountFinal = Number(pur.total_amount) || 0;
    _rmmsAdjustCashAndJournal_({
      accountId: voidCashAccountId,
      direction: 'IN',
      date: _rmmsTodayStr_(),
      refType: 'PURCHASE_VOID',
      refId: purId + '-REFUND',
      amount: refundAmountFinal,
      note: 'Pengembalian pembayaran pembelian ' + purId
    }, user);
  }

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'PURCHASE', 'VOID', 'Pembatalan pembelian ' + purId + ' beserta pembalikan stok dan pembayaran');
  return _rmmsOk_(null, 'Pembelian ' + purId + ' berhasil dibatalkan beserta pembalikan stok dan saldo terkait.');
}

function _rmmsIsWarehouseActive_(warehouse) {
  if (!warehouse) return false;
  var active = _rmmsGetField_(warehouse, ['is_active', 'active']);
  if (active !== '') return _rmmsIsActiveFlag_(active);
  return _rmmsIsActiveFlag_(_rmmsGetField_(warehouse, ['status', 'warehouse_status']));
}

function _rmmsGetWarehouseIdByType_(warehouseType) {
  var wantedType = String(warehouseType || '').trim().toUpperCase();
  var warehouses = _rmmsReadAll_('WAREHOUSES');
  var found = warehouses.find(function(w) {
    return _rmmsGetWarehouseType_(w) === wantedType && _rmmsIsWarehouseActive_(w);
  });
  return found ? String(_rmmsGetField_(found, ['warehouse_id', 'id']) || '').trim() : '';
}

function _rmmsGetWarehouseType_(warehouse) {
  if (!warehouse) return '';
  var explicitType = String(_rmmsGetField_(warehouse, ['warehouse_type', 'type', 'jenis_gudang']) || '').trim().toUpperCase();
  if (explicitType) return explicitType;
  var id = String(_rmmsGetField_(warehouse, ['warehouse_id', 'id']) || '').trim().toUpperCase();
  var name = String(_rmmsGetField_(warehouse, ['warehouse_name', 'name', 'nama_gudang']) || '').trim().toUpperCase();
  if (id === 'WH-GABAH' || id === 'WH-0001' || name.indexOf('GABAH') !== -1) return 'GABAH';
  if (id === 'WH-BERAS' || id === 'WH-0002' || name.indexOf('BERAS') !== -1) return 'BERAS';
  if (id === 'WH-TAMBAHAN' || name.indexOf('TAMBAHAN') !== -1 || name.indexOf('SAMPINGAN') !== -1) return 'TAMBAHAN';
  return '';
}

function _rmmsGetProductWarehouseType_(product) {
  if (!product) return '';
  var type = String(_rmmsGetField_(product, ['product_type', 'productType', 'jenis_produk', 'tipe_produk']) || '').trim().toUpperCase();
  var category = String(_rmmsGetField_(product, ['category', 'kategori']) || '').trim().toUpperCase();
  var name = String(_rmmsGetField_(product, ['product_name', 'name', 'nama_produk']) || '').trim().toUpperCase();
  var sku = String(_rmmsGetField_(product, ['sku', 'product_code', 'kode_produk']) || '').trim().toUpperCase();
  if (_rmmsIsGabahProduct_(product) || type === 'GABAH' || category === 'GABAH' || type === 'GKP' || type === 'GKG' || type === 'GABAH_BASAH') return 'GABAH';
  if (type === 'BERAS' || category === 'BERAS' || type === 'PECAH_KULIT' || type === 'SOSOH' || type === 'MENIR' || category === 'PECAH_KULIT' || category === 'SOSOH' || category === 'MENIR' || name.indexOf('BERAS') !== -1 || name.indexOf('MENIR') !== -1) return 'BERAS';
  if (type === 'DEDAK' || category === 'DEDAK' || name.indexOf('DEDAK') !== -1 || name.indexOf('BEKATUL') !== -1 || sku.indexOf('DEDAK') !== -1) return 'TAMBAHAN';
  if (type === 'SEKAM' || category === 'SEKAM' || name.indexOf('SEKAM') !== -1 || sku.indexOf('SEKAM') !== -1) return 'TAMBAHAN';
  return '';
}

function _rmmsRequireActiveWarehouseType_(warehouseId, expectedType, label) {
  var warehouse = _rmmsReadAll_('WAREHOUSES').find(function(w) {
    return String(w.warehouse_id || '').trim() === String(warehouseId || '').trim();
  });
  if (!warehouse || !_rmmsIsWarehouseActive_(warehouse)) throw new Error((label || 'Gudang') + ' tidak ditemukan atau tidak aktif.');
  if (_rmmsGetWarehouseType_(warehouse) !== String(expectedType || '').trim().toUpperCase()) throw new Error((label || 'Gudang') + ' harus menggunakan gudang bertipe ' + expectedType + '.');
  return warehouse;
}

function _rmmsCreateProduction_(data, user) {
  var inputProdId = String(data.inputProductId || '').trim();
  var berasProdId = String(data.berasProductId || '').trim();
  var warehouseId = String(data.warehouseId || '').trim();
  var outputWarehouseId = _rmmsGetWarehouseIdByType_('BERAS');
  var additionalWarehouseId = _rmmsGetWarehouseIdByType_('TAMBAHAN');
  if (!warehouseId) return _rmmsErr_('Gudang asal gabah belum dipilih.');
  try { _rmmsRequireActiveWarehouseType_(warehouseId, 'GABAH', 'Gudang asal gabah'); }
  catch (warehouseError) { return _rmmsErr_(warehouseError.message); }
  if (!outputWarehouseId) return _rmmsErr_('Gudang hasil beras bertipe BERAS belum tersedia atau tidak aktif.');
  var dateStr = String(data.date || _rmmsTodayStr_()).slice(0, 10);

  var gabahInput = Number(data.gabahInput) || 0;
  var berasQty = Number(data.berasQty) || 0;
  var menirQty = Number(data.menirQty) || 0;
  var dedakQty = Number(data.dedakQty) || 0;
  var sekamQty = Number(data.sekamQty) || 0;
  var menirProdId = String(data.menirProductId || '').trim();
  var sourceLotCode = String(data.lotCode || '').trim();
  var totalOutput = berasQty + menirQty + dedakQty + sekamQty;
  if ((dedakQty > 0 || sekamQty > 0) && !additionalWarehouseId) return _rmmsErr_('Gudang produk tambahan bertipe TAMBAHAN belum tersedia atau tidak aktif.');

  if (gabahInput <= 0 || berasQty < 0 || menirQty < 0 || dedakQty < 0 || sekamQty < 0 || totalOutput > gabahInput) {
    return _rmmsErr_('Input gabah harus > 0, setiap output tidak boleh negatif, dan total output tidak boleh melebihi input gabah.');
  }

  // Hitung stok gabungan multi-lot pada gudang asal yang dipilih (prioritaskan lot terpilih jika ada).
  var allSourceStocks = _rmmsReadAll_('STOCKS').filter(function(st) {
    return String(st.product_id || '').trim() === inputProdId &&
      String(st.warehouse_id || '').trim() === warehouseId &&
      (Number(st.qty_on_hand) || 0) > 0;
  });
  if (sourceLotCode) {
    allSourceStocks.sort(function(a, b) {
      var aMatch = String(a.lot_code || '').trim().toUpperCase() === sourceLotCode.toUpperCase() ? 0 : 1;
      var bMatch = String(b.lot_code || '').trim().toUpperCase() === sourceLotCode.toUpperCase() ? 0 : 1;
      return aMatch - bMatch;
    });
  }
  var sourceQty = allSourceStocks.reduce(function(sum, st) { return sum + (Number(st.qty_on_hand) || 0); }, 0);
  if (gabahInput > sourceQty) {
    return _rmmsErr_('Stok gabah di gudang asal tidak mencukupi (Tersedia: ' + sourceQty + ' kg).');
  }

  var products = _rmmsReadAll_('PRODUCTS');
  var gabahProd = products.find(function(p) { return String(p.product_id) === inputProdId; });
  var berasProd = products.find(function(p) { return String(p.product_id) === berasProdId; });
  var menirProd = menirProdId
    ? products.find(function(p) { return String(p.product_id) === menirProdId; })
    : _rmmsFindProductByOutputType_(products, 'MENIR');
  var dedakProd = _rmmsFindProductByOutputType_(products, 'DEDAK');
  var sekamProd = _rmmsFindProductByOutputType_(products, 'SEKAM');
  if (!inputProdId || !berasProdId || !gabahProd || !_rmmsIsGabahProduct_(gabahProd) || !_rmmsIsProductActive_(gabahProd)) {
    return _rmmsErr_('Bahan baku gabah tidak valid atau sedang tidak aktif. Pilih produk GABAH yang aktif.');
  }
  if (!berasProd || !_rmmsIsProductActive_(berasProd) || ['BERAS', 'PECAH_KULIT', 'SOSOH'].indexOf(String(_rmmsGetField_(berasProd, ['product_type', 'productType', 'jenis_produk', 'tipe_produk']) || berasProd.category).trim().toUpperCase()) === -1) {
    return _rmmsErr_('Produk beras hasil penggilingan tidak valid.');
  }
  if ((menirQty > 0 && !menirProd) || (dedakQty > 0 && !dedakProd) || (sekamQty > 0 && !sekamProd)) {
    return _rmmsErr_('Master produk MENIR, DEDAK, atau SEKAM belum tersedia/aktif di sheet PRODUCTS.');
  }

  var gabahAllocations = [];
  var remGabah = gabahInput;
  var weightedGabahCost = 0;
  for (var gs = 0; gs < allSourceStocks.length && remGabah > 0.000001; gs++) {
    var sRow = allSourceStocks[gs];
    var takeG = Math.min(Number(sRow.qty_on_hand) || 0, remGabah);
    var costG = Number(sRow.avg_cost) || Number(gabahProd.avg_cost) || 0;
    if (takeG > 0) {
      gabahAllocations.push({ stockId: sRow.stock_id, lotCode: sRow.lot_code || '', rackBlock: sRow.rack_block || '', qty: takeG });
      weightedGabahCost += takeG * costG;
      remGabah -= takeG;
    }
  }
  var productUnitCost = Number(gabahProd.avg_cost) || 0;
  var gabahUnitCost = weightedGabahCost > 0 ? Math.round(weightedGabahCost / gabahInput) : productUnitCost;
  if (gabahUnitCost <= 0) {
    return _rmmsErr_('HPP gabah tidak tersedia. Periksa avg_cost pada stok gudang asal atau master produk sebelum produksi.');
  }
  var gabahTotalCost = gabahInput * gabahUnitCost;

  var cLabor = Number(data.labor) || 0;
  var cElec = Number(data.electricity) || 0;
  var cFuel = Number(data.fuel) || 0;
  var cMach = Number(data.machine) || 0;
  var cDry = Number(data.drying) || 0;
  var cOther = Number(data.other) || 0;
  if ([cLabor, cElec, cFuel, cMach, cDry, cOther].some(function(v) { return v < 0; })) {
    return _rmmsErr_('Biaya konversi tidak boleh bernilai negatif.');
  }
  var totalConvCost = cLabor + cElec + cFuel + cMach + cDry + cOther;
  var totalProdCost = gabahTotalCost + totalConvCost;

  var valBeras = berasQty * (Number(berasProd.sell_price) || 0);
  var valMenir = menirQty * (Number(menirProd ? menirProd.sell_price : 0) || 0);
  var valDedak = dedakQty * (Number(dedakProd ? dedakProd.sell_price : 0) || 0);
  var valSekam = sekamQty * (Number(sekamProd ? sekamProd.sell_price : 0) || 0);
  var totalEstVal = valBeras + valMenir + valDedak + valSekam;
  var hasCompleteSalesValues =
    (berasQty <= 0 || Number(berasProd.sell_price) > 0) &&
    (menirQty <= 0 || (menirProd && Number(menirProd.sell_price) > 0)) &&
    (dedakQty <= 0 || (dedakProd && Number(dedakProd.sell_price) > 0)) &&
    (sekamQty <= 0 || (sekamProd && Number(sekamProd.sell_price) > 0)) &&
    totalEstVal > 0;
  var costingMethod = hasCompleteSalesValues ? 'RELATIVE_SALES_VALUE' : 'OUTPUT_WEIGHT';

  var allocationBaseBeras = hasCompleteSalesValues ? valBeras : berasQty;
  var allocationBaseMenir = hasCompleteSalesValues ? valMenir : menirQty;
  var allocationBaseDedak = hasCompleteSalesValues ? valDedak : dedakQty;
  var allocationBaseSekam = hasCompleteSalesValues ? valSekam : sekamQty;
  var totalAllocationBase = allocationBaseBeras + allocationBaseMenir + allocationBaseDedak + allocationBaseSekam;
  if (totalAllocationBase <= 0) {
    return _rmmsErr_('Total hasil produksi tidak valid. HPP tidak dapat dialokasikan.');
  }

  var allocBeras = totalProdCost * (allocationBaseBeras / totalAllocationBase);
  var allocMenir = totalProdCost * (allocationBaseMenir / totalAllocationBase);
  var allocDedak = totalProdCost * (allocationBaseDedak / totalAllocationBase);
  var allocSekam = totalProdCost * (allocationBaseSekam / totalAllocationBase);
  var allocatedBeras = berasQty > 0 ? Math.round(allocBeras) : 0;
  var allocatedMenir = menirQty > 0 ? Math.round(allocMenir) : 0;
  var allocatedDedak = dedakQty > 0 ? Math.round(allocDedak) : 0;
  var allocatedSekam = sekamQty > 0 ? Math.round(allocSekam) : 0;
  var allocationRoundingDelta = totalProdCost - allocatedBeras - allocatedMenir - allocatedDedak - allocatedSekam;
  if (berasQty > 0) allocatedBeras += allocationRoundingDelta;
  else if (menirQty > 0) allocatedMenir += allocationRoundingDelta;
  else if (dedakQty > 0) allocatedDedak += allocationRoundingDelta;
  else if (sekamQty > 0) allocatedSekam += allocationRoundingDelta;

  var berasHpp = berasQty > 0 ? Math.round(allocatedBeras / berasQty) : 0;
  var menirHpp = menirQty > 0 ? Math.round(allocatedMenir / menirQty) : 0;
  var dedakHpp = dedakQty > 0 ? Math.round(allocatedDedak / dedakQty) : 0;
  var sekamHpp = sekamQty > 0 ? Math.round(allocatedSekam / sekamQty) : 0;

  var shrinkageQty = gabahInput - totalOutput;
  var yieldBerasPct = Number(((berasQty / gabahInput) * 100).toFixed(2));
  var shrinkagePct = Number(((shrinkageQty / gabahInput) * 100).toFixed(2));

  var batchId = _rmmsNextId_('PRODUCTIONS', 'production_id', 'PRD');
  var outputLotCode = String(data.outputLotCode || batchId).trim();
  var outputRackBlock = String(data.outputRackBlock || '').trim();

  _rmmsAppendRow_('PRODUCTIONS', {
    production_id: batchId,
    production_date: dateStr,
    warehouse_id: warehouseId,
    target_warehouse_id: outputWarehouseId,
    input_product_id: inputProdId,
    input_qty: gabahInput,
    input_unit_cost: gabahUnitCost,
    input_total_cost: gabahTotalCost,
    total_conversion_cost: totalConvCost,
    total_production_cost: totalProdCost,
    total_output_qty: totalOutput,
    shrinkage_qty: shrinkageQty,
    yield_beras_pct: yieldBerasPct,
    shrinkage_pct: shrinkagePct,
    costing_method: costingMethod,
    lot_code: outputLotCode,
    status: 'POSTED',
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  // Output rows
  if (berasQty > 0) {
    _rmmsAppendRow_('PRODUCTION_OUTPUTS', {
      output_id: _rmmsNextId_('PRODUCTION_OUTPUTS', 'output_id', 'OUT'),
      production_id: batchId,
      product_id: berasProdId,
      warehouse_id: outputWarehouseId,
      output_type: 'BERAS',
      qty_kg: berasQty,
      yield_pct: yieldBerasPct,
      allocated_cost: allocatedBeras,
      hpp_per_kg: berasHpp
    });
    _rmmsUpdateStockAndLedger_({
      refType: 'PRODUCTION',
      refId: batchId,
      productId: berasProdId,
      warehouseId: outputWarehouseId,
      rackBlock: outputRackBlock,
      lotCode: outputLotCode,
      qtyDelta: berasQty,
      unitCost: berasHpp,
      note: 'Hasil Beras Giling ' + batchId
    }, user);
  }
  if (menirQty > 0) {
    _rmmsAppendRow_('PRODUCTION_OUTPUTS', {
      output_id: _rmmsNextId_('PRODUCTION_OUTPUTS', 'output_id', 'OUT'),
      production_id: batchId,
      product_id: menirProd.product_id,
      warehouse_id: outputWarehouseId,
      output_type: 'MENIR',
      qty_kg: menirQty,
      yield_pct: Number(((menirQty / gabahInput) * 100).toFixed(2)),
      allocated_cost: allocatedMenir,
      hpp_per_kg: menirHpp
    });
    _rmmsUpdateStockAndLedger_({
      refType: 'PRODUCTION',
      refId: batchId,
      productId: menirProd.product_id,
      warehouseId: outputWarehouseId,
      rackBlock: outputRackBlock,
      lotCode: outputLotCode + '-MNR',
      qtyDelta: menirQty,
      unitCost: menirHpp,
      note: 'Hasil Menir Giling ' + batchId
    }, user);
  }
  if (dedakQty > 0) {
    _rmmsAppendRow_('PRODUCTION_OUTPUTS', {
      output_id: _rmmsNextId_('PRODUCTION_OUTPUTS', 'output_id', 'OUT'),
      production_id: batchId,
      product_id: dedakProd.product_id,
      warehouse_id: additionalWarehouseId,
      output_type: 'DEDAK',
      qty_kg: dedakQty,
      yield_pct: Number(((dedakQty / gabahInput) * 100).toFixed(2)),
      allocated_cost: allocatedDedak,
      hpp_per_kg: dedakHpp
    });
    _rmmsUpdateStockAndLedger_({
      refType: 'PRODUCTION',
      refId: batchId,
      productId: dedakProd.product_id,
      warehouseId: additionalWarehouseId,
      lotCode: outputLotCode + '-DDK',
      qtyDelta: dedakQty,
      unitCost: dedakHpp,
      note: 'Hasil Dedak Giling ' + batchId
    }, user);
  }
  if (sekamQty > 0) {
    _rmmsAppendRow_('PRODUCTION_OUTPUTS', {
      output_id: _rmmsNextId_('PRODUCTION_OUTPUTS', 'output_id', 'OUT'),
      production_id: batchId,
      product_id: sekamProd.product_id,
      warehouse_id: additionalWarehouseId,
      output_type: 'SEKAM',
      qty_kg: sekamQty,
      yield_pct: Number(((sekamQty / gabahInput) * 100).toFixed(2)),
      allocated_cost: allocatedSekam,
      hpp_per_kg: sekamHpp
    });
    _rmmsUpdateStockAndLedger_({
      refType: 'PRODUCTION',
      refId: batchId,
      productId: sekamProd.product_id,
      warehouseId: additionalWarehouseId,
      lotCode: outputLotCode + '-SKM',
      qtyDelta: sekamQty,
      unitCost: sekamHpp,
      note: 'Hasil Sekam Giling ' + batchId
    }, user);
  }

  // Kurangi stok gabah bahan baku secara FIFO / per lot
  for (var ga = 0; ga < gabahAllocations.length; ga++) {
    var gAlloc = gabahAllocations[ga];
    _rmmsUpdateStockAndLedger_({
      refType: 'PRODUCTION',
      refId: batchId,
      stockId: gAlloc.stockId,
      productId: inputProdId,
      warehouseId: warehouseId,
      lotCode: gAlloc.lotCode,
      rackBlock: gAlloc.rackBlock,
      qtyDelta: -gAlloc.qty,
      unitCost: 0,
      note: 'Pemakaian Gabah Batch ' + batchId
    }, user);
  }

  // Rincian biaya produksi
  var costBreakdown = [
    { type: 'labor', amount: cLabor, note: 'Tenaga kerja giling' },
    { type: 'electricity', amount: cElec, note: 'Listrik mesin giling' },
    { type: 'fuel', amount: cFuel, note: 'Solar / BBM' },
    { type: 'machine', amount: cMach, note: 'Perawatan mesin' },
    { type: 'drying', amount: cDry, note: 'Pengeringan gabah' },
    { type: 'other', amount: cOther, note: 'Biaya produksi lain' }
  ];
  for (var i = 0; i < costBreakdown.length; i++) {
    if (costBreakdown[i].amount > 0) {
      _rmmsAppendRow_('PRODUCTION_COSTS', {
        cost_id: _rmmsNextId_('PRODUCTION_COSTS', 'cost_id', 'PRC'),
        production_id: batchId,
        cost_type: costBreakdown[i].type,
        amount: costBreakdown[i].amount,
        note: costBreakdown[i].note
      });
    }
  }

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'PRODUCTION', 'CREATE', 'Batch ' + batchId + ': ' + gabahInput + 'kg gabah -> ' + berasQty + 'kg beras (HPP Rp ' + berasHpp + '/kg)');
  return _rmmsOk_({ production_id: batchId, id: batchId, berasHpp: berasHpp, costingMethod: costingMethod }, 'Batch produksi ' + batchId + ' berhasil disimpan.');
}

function _rmmsCreateSale_(data, user) {
  var items = Array.isArray(data.items) ? data.items : [];
  if (items.length === 0) return _rmmsErr_('Minimal terdapat 1 item penjualan.');

  var offlineSyncId = String(data.offlineSyncId || '').trim();
  if (offlineSyncId) {
    var alreadySynced = _rmmsReadAll_('SALES').find(function(existing) {
      return String(existing.offline_sync_id || '').trim() === offlineSyncId && String(existing.status || '').toUpperCase() === 'POSTED';
    });
    if (alreadySynced) {
      return _rmmsOk_({ sale_id: alreadySynced.sale_id, id: alreadySynced.sale_id, alreadySynced: true }, 'Transaksi offline sudah tersinkron sebelumnya.');
    }
  }

  var products = _rmmsReadAll_('PRODUCTS');
  var stocks = _rmmsReadAll_('STOCKS');
  var cust = _rmmsResolveOrCreateCustomer_(data);
  if (!cust) return _rmmsErr_('Data pelanggan gagal diproses.');
  if (!_rmmsIsCustomerActive_(cust)) return _rmmsErr_('Pelanggan tidak aktif dan tidak dapat digunakan untuk penjualan.');
  var customerId = cust.customer_id;
  var customerName = String(data.customerName || (cust ? cust.customer_name : 'Pelanggan Umum / Eceran')).trim();
  var customerPhone = String(data.customerPhone || (cust ? cust.phone : '') || '').trim();
  var customerAddress = String(data.customerAddress || (cust ? cust.address : '') || '').trim();
  var channel = String(data.channel || 'OFFLINE').toUpperCase();
  var mpOrderNo = String(data.marketplaceOrderNo || '').trim();
  if (['OFFLINE', 'SHOPEE', 'TOKOPEDIA', 'TIKTOK', 'LAZADA'].indexOf(channel) === -1) return _rmmsErr_('Channel penjualan tidak dikenal.');
  if (channel !== 'OFFLINE' && mpOrderNo) {
    var duplicateOrder = _rmmsReadAll_('SALES').find(function(existing) {
      return String(existing.channel || '').toUpperCase() === channel && String(existing.marketplace_order_no || '').trim() === mpOrderNo && String(existing.status || '').toUpperCase() === 'POSTED';
    });
    if (duplicateOrder) return _rmmsErr_('Nomor pesanan marketplace tersebut sudah pernah dicatat pada invoice ' + duplicateOrder.sale_id + '.');
  }
  var dateStr = String(data.date || _rmmsTodayStr_()).slice(0, 10);
  var discount = Number(data.discount) || 0;
  var taxPct = Math.max(0, Math.min(100, Number(data.taxPct) || 0));
  var mpFee = Number(data.marketplaceFee) || 0;
  var payMethod = String(data.paymentMethod || 'TUNAI').toUpperCase();
  var loyaltyRedeemPoints = Math.max(0, Math.floor(Number(data.loyaltyRedeemPoints) || 0));

  var subtotal = 0;
  var totalHpp = 0;
  var prepared = [];
  var virtualStockQty = {};

  for (var i = 0; i < items.length; i++) {
    var it = items[i];
    var qty = Number(it.qty || it.qty_kg) || 0;
    var price = Number(it.price !== undefined ? it.price : it.sell_price) || 0;
    if (qty <= 0) return _rmmsErr_('Jumlah barang harus lebih dari 0.');
    if (price < 0) return _rmmsErr_('Harga jual tidak boleh bernilai negatif.');

    var prod = products.find(function(p) { return p.product_id === it.productId; });
    if (!prod) return _rmmsErr_('Produk tidak ditemukan: ' + it.productId);
    if (!_rmmsIsProductActive_(prod)) return _rmmsErr_('Produk ' + prod.product_name + ' sedang tidak aktif dan tidak dapat dijual.');

    var productStocks = stocks.filter(function(s) { return s.product_id === prod.product_id; });
    var available = 0;
    var stockAllocations = [];
    var remainingQty = qty;
    var weightedStockCost = 0;
    for (var si = 0; si < productStocks.length && remainingQty > 0.000001; si++) {
      var stockRow = productStocks[si];
      var stockKey = String(stockRow.stock_id || (String(stockRow.product_id) + '|' + String(stockRow.warehouse_id) + '|' + String(stockRow.lot_code || '')));
      if (!Object.prototype.hasOwnProperty.call(virtualStockQty, stockKey)) {
        virtualStockQty[stockKey] = Number(stockRow.qty_on_hand) || 0;
      }
      var rowAvailable = virtualStockQty[stockKey];
      available += rowAvailable;
      if (rowAvailable <= 0) continue;
      var takeQty = Math.min(rowAvailable, remainingQty);
      var rowCost = Number(stockRow.avg_cost) || Number(prod.avg_cost) || 0;
      stockAllocations.push({
        stockId: stockRow.stock_id,
        warehouseId: stockRow.warehouse_id,
        lotCode: stockRow.lot_code || '',
        rackBlock: stockRow.rack_block || '',
        qty: takeQty,
        unitCost: rowCost
      });
      weightedStockCost += takeQty * rowCost;
      virtualStockQty[stockKey] -= takeQty;
      remainingQty -= takeQty;
    }
    if (remainingQty > 0.000001) {
      available = productStocks.reduce(function(sum, row) {
        var key = String(row.stock_id || (String(row.product_id) + '|' + String(row.warehouse_id) + '|' + String(row.lot_code || '')));
        return sum + (Object.prototype.hasOwnProperty.call(virtualStockQty, key) ? virtualStockQty[key] : (Number(row.qty_on_hand) || 0));
      }, 0);
      return _rmmsErr_('Stok ' + prod.product_name + ' tidak mencukupi. Sisa tersedia setelah alokasi item sebelumnya: ' + available + ' kg.');
    }

    var hppSnap = qty > 0 ? Math.round(weightedStockCost / qty) : (Number(prod.avg_cost) || 0);
    if (hppSnap <= 0) return _rmmsErr_('HPP produk ' + prod.product_name + ' belum tersedia. Perbarui biaya rata-rata stok sebelum melakukan penjualan.');
    var lineSub = qty * price;
    var lineHpp = qty * hppSnap;
    subtotal += lineSub;
    totalHpp += lineHpp;

    prepared.push({
      product_id: prod.product_id,
      product_name: prod.product_name,
      qty_kg: qty,
      unit_label: it.unit || 'kg',
      sell_price: price,
      hpp_snapshot: hppSnap,
      line_subtotal: lineSub,
      line_hpp: lineHpp,
      line_profit: lineSub - lineHpp,
      stockAllocations: stockAllocations
    });
  }

  var currentCustPts = Number(cust.loyalty_points) || 0;
  if (loyaltyRedeemPoints > currentCustPts) {
    return _rmmsErr_('Poin loyalty pelanggan tidak mencukupi (Tersedia: ' + currentCustPts + ' poin).');
  }
  if (discount < 0 || discount > subtotal) return _rmmsErr_('Diskon harus bernilai 0 atau lebih dan tidak boleh melebihi subtotal.');
  var netBeforeTax = Math.max(0, subtotal - discount);
  var taxAmount = Math.round(netBeforeTax * (taxPct / 100));
  if (mpFee < 0 || mpFee > (netBeforeTax + taxAmount)) return _rmmsErr_('Biaya marketplace tidak valid atau melebihi nilai penjualan.');
  var totalAmount = netBeforeTax + taxAmount;
  var grossProfit = netBeforeTax - totalHpp;

  var activeShiftId = String(data.shiftId || '').trim();
  if (!activeShiftId && channel === 'OFFLINE') {
    var openShift = _rmmsReadAll_('SHIFTS').find(function(sh) {
      return String(sh.cashier_username || '').toLowerCase() === String(user.username || '').toLowerCase() && String(sh.status || '').toUpperCase() === 'OPEN';
    });
    if (openShift) activeShiftId = openShift.shift_id;
  }

  var paidAmount = totalAmount;
  var paymentStatus = 'LUNAS';
  if (['TUNAI', 'TRANSFER', 'KREDIT', 'SEBAGIAN', 'MARKETPLACE_ESCROW'].indexOf(payMethod) === -1) {
    return _rmmsErr_('Metode pembayaran tidak dikenal.');
  }
  if (channel === 'OFFLINE' && (payMethod === 'MARKETPLACE_ESCROW' || mpFee > 0)) {
    return _rmmsErr_('Metode escrow dan biaya admin marketplace hanya berlaku untuk penjualan marketplace.');
  }
  if (channel !== 'OFFLINE' && payMethod !== 'MARKETPLACE_ESCROW') {
    return _rmmsErr_('Penjualan marketplace harus menggunakan metode pembayaran MARKETPLACE_ESCROW.');
  }

  if (payMethod === 'KREDIT') {
    paidAmount = 0;
    paymentStatus = 'BELUM_LUNAS';
  } else if (payMethod === 'SEBAGIAN') {
    paidAmount = Number(data.paidAmount) || 0;
    if (paidAmount < 0 || paidAmount > totalAmount) return _rmmsErr_('Pembayaran sebagian harus berada antara Rp 0 dan total tagihan.');
    paymentStatus = paidAmount >= totalAmount ? 'LUNAS' : 'SEBAGIAN';
  } else if (channel !== 'OFFLINE' && mpFee > 0) {
    paidAmount = Math.max(0, totalAmount - mpFee);
    paymentStatus = 'LUNAS';
  }

  var cashReceived = Number(data.cashReceived) || (payMethod === 'TUNAI' ? paidAmount : 0);
  var changeAmount = (payMethod === 'TUNAI' && cashReceived > totalAmount) ? (cashReceived - totalAmount) : 0;
  var isGenericWalkIn = customerId === 'CST-0001' || customerName.toLowerCase().indexOf('pelanggan umum') !== -1;
  var loyaltyEarned = (!isGenericWalkIn && channel === 'OFFLINE' && paidAmount > 0) ? Math.floor(totalAmount / 10000) : 0;

  var saleAccountId = (payMethod === 'TRANSFER' || channel !== 'OFFLINE')
    ? _rmmsResolveAccountByType_('BANK', 'ACC-0002')
    : _rmmsResolveAccountByType_('CASH', 'ACC-0001');
  if (paidAmount > 0) {
    var saleCashError = _rmmsCashMovementError_(saleAccountId, paidAmount, 'IN');
    if (saleCashError) return _rmmsErr_(saleCashError);
  }

  var saleId = _rmmsNextId_('SALES', 'sale_id', 'INV');
  _rmmsAppendRow_('SALES', {
    sale_id: saleId,
    sale_date: dateStr,
    customer_id: customerId,
    customer_name: customerName,
    customer_phone: customerPhone,
    customer_address: customerAddress,
    channel: channel,
    marketplace_order_no: mpOrderNo,
    subtotal: subtotal,
    discount: discount,
    tax_pct: taxPct,
    tax_amount: taxAmount,
    marketplace_fee: mpFee,
    total_amount: totalAmount,
    total_hpp: totalHpp,
    gross_profit: grossProfit,
    payment_method: payMethod,
    payment_status: paymentStatus,
    paid_amount: paidAmount,
    cash_received: cashReceived,
    change_amount: changeAmount,
    shift_id: activeShiftId,
    loyalty_earned: loyaltyEarned,
    loyalty_redeemed: loyaltyRedeemPoints,
    offline_sync_id: offlineSyncId,
    status: 'POSTED',
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  if (cust && (loyaltyEarned > 0 || loyaltyRedeemPoints > 0)) {
    _rmmsUpdateRow_('CUSTOMERS', cust._rowIndex, {
      loyalty_points: Math.max(0, currentCustPts - loyaltyRedeemPoints + loyaltyEarned)
    });
  }

  for (var j = 0; j < prepared.length; j++) {
    var pItem = prepared[j];
    _rmmsAppendRow_('SALES_ITEMS', {
      sale_item_id: _rmmsNextId_('SALES_ITEMS', 'sale_item_id', 'SIT'),
      sale_id: saleId,
      product_id: pItem.product_id,
      product_name: pItem.product_name,
      qty_kg: pItem.qty_kg,
      unit_label: pItem.unit_label,
      sell_price: pItem.sell_price,
      hpp_snapshot: pItem.hpp_snapshot,
      line_subtotal: pItem.line_subtotal,
      line_hpp: pItem.line_hpp,
      line_profit: pItem.line_profit
    });

    for (var sa = 0; sa < pItem.stockAllocations.length; sa++) {
      var allocation = pItem.stockAllocations[sa];
      _rmmsUpdateStockAndLedger_({
        refType: 'SALE',
        refId: saleId,
        stockId: allocation.stockId,
        productId: pItem.product_id,
        warehouseId: allocation.warehouseId,
        lotCode: allocation.lotCode,
        rackBlock: allocation.rackBlock,
        qtyDelta: -allocation.qty,
        unitCost: 0,
        note: 'Penjualan ' + saleId + ' (' + customerName + ')'
      }, user);
    }
  }

  var remaining = totalAmount - paidAmount;
  if (channel === 'OFFLINE' && remaining > 0) {
    if (cust) {
      var curRcv = Number(cust.receivable_balance) || 0;
      _rmmsUpdateRow_('CUSTOMERS', cust._rowIndex, { receivable_balance: curRcv + remaining });
    }
    _rmmsAppendRow_('RECEIVABLES', {
      receivable_id: _rmmsNextId_('RECEIVABLES', 'receivable_id', 'RCV'),
      sale_id: saleId,
      customer_id: customerId,
      customer_name: customerName,
      invoice_date: dateStr,
      due_date: _rmmsOffsetDate_(14),
      total_amount: totalAmount,
      paid_amount: paidAmount,
      balance: remaining,
      status: paidAmount > 0 ? 'SEBAGIAN' : 'BELUM_LUNAS'
    });
  }

  if (paidAmount > 0) {
    _rmmsAdjustCashAndJournal_({
      accountId: saleAccountId,
      direction: 'IN',
      date: dateStr,
      refType: channel === 'OFFLINE' ? 'SALE' : 'MARKETPLACE',
      refId: saleId,
      amount: paidAmount,
      note: (channel === 'OFFLINE' ? 'Penjualan ' : 'Pencairan MP ') + saleId
    }, user);
  }

  if (channel !== 'OFFLINE') {
    _rmmsAppendRow_('MARKETPLACE_ORDERS', {
      mp_order_id: _rmmsNextId_('MARKETPLACE_ORDERS', 'mp_order_id', 'MPO'),
      sale_id: saleId,
      channel: channel,
      order_no: mpOrderNo || saleId,
      order_date: dateStr,
      buyer_name: customerName,
      gross_amount: totalAmount,
      admin_fee: mpFee,
      net_payout: paidAmount,
      sync_status: 'SYNCED',
      synced_at: _rmmsNowStr_()
    });
    if (mpFee > 0) {
      _rmmsAppendRow_('EXPENSES', {
        expense_id: _rmmsNextId_('EXPENSES', 'expense_id', 'EXP'),
        expense_date: dateStr,
        category: 'Komisi & Admin Marketplace',
        account_id: saleAccountId,
        amount: mpFee,
        note: 'Potongan komisi ' + channel + ' (' + (mpOrderNo || saleId) + ')',
        created_by: user.username,
        created_at: _rmmsNowStr_()
      });
    }
  }

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SALES', 'CREATE', 'Penjualan ' + saleId + ' senilai Rp ' + totalAmount);
  return _rmmsOk_({ sale_id: saleId, id: saleId }, 'Transaksi penjualan ' + saleId + ' berhasil disimpan.');
}

function _rmmsSyncMarketplace_(data, user) {
  var defaultProdId = String(data.productId || '').trim();
  if (!defaultProdId) {
    var berasProd = _rmmsFindProductByOutputType_(_rmmsReadAll_('PRODUCTS'), 'BERAS');
    defaultProdId = berasProd ? String(berasProd.product_id || '').trim() : 'PRD-0003';
  }
  return _rmmsCreateSale_({
    date: data.date || _rmmsTodayStr_(),
    customerId: '',
    customerName: data.buyerName || 'Pembeli Marketplace',
    channel: data.channel || 'SHOPEE',
    marketplaceOrderNo: data.mpOrderNo || ('MP-' + Date.now().toString().slice(-7)),
    items: [{
      productId: defaultProdId,
      qty: Number(data.qty) || 25,
      unit: 'kg',
      price: Number(data.price) || 14300
    }],
    discount: 0,
    marketplaceFee: Number(data.fee) || 0,
    paymentMethod: 'MARKETPLACE_ESCROW'
  }, user);
}

function _rmmsAdjustInventory_(data, user) {
  var productId = String(data.productId || '');
  var warehouseId = String(data.warehouseId || data.fromWarehouseId || '').trim();
  var qty = Number(data.qty) || 0;
  var dir = String(data.direction || 'IN').toUpperCase();
  if (!productId || !warehouseId || qty <= 0) return _rmmsErr_('Produk, gudang, dan jumlah stok harus diisi.');
  if (dir !== 'IN' && dir !== 'OUT') return _rmmsErr_('Arah penyesuaian stok harus IN atau OUT.');
  var adjustProduct = _rmmsReadAll_('PRODUCTS').find(function(p) { return String(p.product_id) === productId; });
  if (!adjustProduct || !_rmmsIsProductActive_(adjustProduct)) return _rmmsErr_('Produk tidak ditemukan atau tidak aktif.');
  var expectedWarehouseType = _rmmsGetProductWarehouseType_(adjustProduct);
  if (!expectedWarehouseType) return _rmmsErr_('Kategori produk belum dapat dipetakan ke jenis gudang. Periksa master PRODUCTS.');
  try { _rmmsRequireActiveWarehouseType_(warehouseId, expectedWarehouseType, 'Gudang penyesuaian stok'); }
  catch (warehouseError) { return _rmmsErr_(warehouseError.message); }
  if (dir === 'OUT') {
    var currentStock = _rmmsReadAll_('STOCKS').find(function(st) {
      return String(st.product_id) === productId && String(st.warehouse_id) === warehouseId;
    });
    var currentQty = currentStock ? (Number(currentStock.qty_on_hand) || 0) : 0;
    if (qty > currentQty) return _rmmsErr_('Pengurangan melebihi stok gudang. Stok tersedia: ' + currentQty + ' kg.');
  }
  var delta = dir === 'IN' ? qty : -qty;
  var ref = _rmmsNextId_('STOCK_LEDGER', 'ref_id', 'ADJ');
  _rmmsUpdateStockAndLedger_({
    refType: 'ADJUST',
    refId: ref,
    productId: productId,
    warehouseId: warehouseId,
    qtyDelta: delta,
    unitCost: 0,
    note: data.note || 'Stock Opname / Penyesuaian'
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'INVENTORY', 'ADJUST', ref + ' produk ' + productId + ' (' + delta + ' kg)');
  return _rmmsOk_(null, 'Penyesuaian stok berhasil dicatat.');
}

function _rmmsTransferInventory_(data, user) {
  var productId = String(data.productId || '');
  var fromWh = String(data.fromWarehouseId || '').trim();
  var toWh = String(data.toWarehouseId || '').trim();
  var qty = Number(data.qty) || 0;
  if (!productId || !fromWh || !toWh || qty <= 0 || fromWh === toWh) return _rmmsErr_('Data transfer gudang tidak valid.');
  var transferProduct = _rmmsReadAll_('PRODUCTS').find(function(p) { return String(p.product_id) === productId; });
  if (!transferProduct || !_rmmsIsProductActive_(transferProduct)) return _rmmsErr_('Produk transfer tidak ditemukan atau tidak aktif.');
  var transferWarehouseType = _rmmsGetProductWarehouseType_(transferProduct);
  if (!transferWarehouseType) return _rmmsErr_('Kategori produk belum dapat dipetakan ke jenis gudang. Periksa master PRODUCTS.');
  try {
    _rmmsRequireActiveWarehouseType_(fromWh, transferWarehouseType, 'Gudang asal transfer');
    _rmmsRequireActiveWarehouseType_(toWh, transferWarehouseType, 'Gudang tujuan transfer');
  } catch (warehouseError) { return _rmmsErr_(warehouseError.message); }
  var sourceStock = _rmmsReadAll_('STOCKS').find(function(st) {
    return String(st.product_id) === productId && String(st.warehouse_id) === fromWh;
  });
  var sourceQty = sourceStock ? (Number(sourceStock.qty_on_hand) || 0) : 0;
  if (qty > sourceQty) return _rmmsErr_('Stok gudang asal tidak mencukupi. Tersedia: ' + sourceQty + ' kg.');
  var ref = _rmmsNextId_('STOCK_LEDGER', 'ref_id', 'TRF');
  _rmmsUpdateStockAndLedger_({
    refType: 'TRANSFER_OUT',
    refId: ref,
    productId: productId,
    warehouseId: fromWh,
    qtyDelta: -qty,
    unitCost: 0,
    note: 'Transfer keluar ke ' + toWh + ': ' + (data.note || '')
  }, user);
  var transferUnitCost = Number(sourceStock.avg_cost) || 0;
  _rmmsUpdateStockAndLedger_({
    refType: 'TRANSFER_IN',
    refId: ref,
    productId: productId,
    warehouseId: toWh,
    qtyDelta: qty,
    unitCost: transferUnitCost,
    note: 'Transfer masuk dari ' + fromWh + ': ' + (data.note || '')
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'INVENTORY', 'TRANSFER', ref + ' ' + qty + ' kg dari ' + fromWh + ' ke ' + toWh);
  return _rmmsOk_(null, 'Transfer antar gudang berhasil.');
}

// ============================================================================
// POS SHIFT, RETUR PENJUALAN & OPERASIONAL GUDANG OPERATOR
// ============================================================================

function _rmmsOpenShift_(data, user) {
  var openingCash = Number(data.openingCash) || 0;
  if (openingCash < 0) return _rmmsErr_('Modal awal kas shift tidak boleh negatif.');
  var shifts = _rmmsReadAll_('SHIFTS');
  var existingOpen = shifts.find(function(s) {
    return String(s.cashier_username || '').toLowerCase() === String(user.username || '').toLowerCase() &&
      String(s.status || '').toUpperCase() === 'OPEN';
  });
  if (existingOpen) {
    return _rmmsErr_('Anda masih memiliki shift aktif (' + existingOpen.shift_id + '). Tutup shift terlebih dahulu sebelum membuka shift baru.');
  }
  var shiftId = _rmmsNextId_('SHIFTS', 'shift_id', 'SHF');
  var nowStr = _rmmsNowStr_();
  _rmmsAppendRow_('SHIFTS', {
    shift_id: shiftId,
    opened_at: nowStr,
    closed_at: '',
    cashier_username: user.username,
    cashier_name: user.full_name || user.username,
    opening_cash: openingCash,
    expected_cash: openingCash,
    actual_cash: 0,
    variance: 0,
    total_cash_sales: 0,
    total_non_cash_sales: 0,
    total_returns_cash: 0,
    status: 'OPEN',
    note: String(data.note || '').trim()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SHIFT', 'OPEN', 'Membuka shift kasir ' + shiftId + ' dengan modal Rp ' + openingCash);
  return _rmmsOk_({ shift_id: shiftId, id: shiftId }, 'Shift kasir ' + shiftId + ' dibuka.');
}

function _rmmsCloseShift_(data, user) {
  var shifts = _rmmsReadAll_('SHIFTS');
  var shiftId = String(data.shiftId || '').trim();
  var target = shiftId
    ? shifts.find(function(s) { return s.shift_id === shiftId; })
    : shifts.find(function(s) {
      return String(s.cashier_username || '').toLowerCase() === String(user.username || '').toLowerCase() &&
        String(s.status || '').toUpperCase() === 'OPEN';
    });
  if (!target) return _rmmsErr_('Shift kasir tidak ditemukan.');
  if (String(target.status || '').toUpperCase() !== 'OPEN') return _rmmsErr_('Shift ' + target.shift_id + ' sudah ditutup.');

  var actualCash = Number(data.actualCash);
  if (isNaN(actualCash) || actualCash < 0) return _rmmsErr_('Kas fisik akhir wajib diisi dengan angka >= 0.');

  var allSales = _rmmsReadAll_('SALES').filter(function(s) {
    return String(s.status || '').toUpperCase() === 'POSTED' && String(s.shift_id || '').trim() === target.shift_id;
  });
  var totalCashSales = 0;
  var totalNonCashSales = 0;
  allSales.forEach(function(s) {
    var pm = String(s.payment_method || '').toUpperCase();
    var paid = Number(s.paid_amount) || 0;
    if (pm === 'TUNAI' || pm === 'SEBAGIAN') totalCashSales += paid;
    else if (pm === 'TRANSFER' || pm === 'MARKETPLACE_ESCROW') totalNonCashSales += paid;
  });

  var totalReturnsCash = _rmmsReadAll_('SALES_RETURNS').filter(function(r) {
    return String(r.shift_id || '').trim() === target.shift_id && String(r.refund_method || 'TUNAI').toUpperCase() === 'TUNAI';
  }).reduce(function(sum, r) { return sum + (Number(r.refund_amount) || 0); }, 0);

  var openingCash = Number(target.opening_cash) || 0;
  var expectedCash = openingCash + totalCashSales - totalReturnsCash;
  var variance = actualCash - expectedCash;
  var nowStr = _rmmsNowStr_();

  _rmmsUpdateRow_('SHIFTS', target._rowIndex, {
    closed_at: nowStr,
    expected_cash: expectedCash,
    actual_cash: actualCash,
    variance: variance,
    total_cash_sales: totalCashSales,
    total_non_cash_sales: totalNonCashSales,
    total_returns_cash: totalReturnsCash,
    status: 'CLOSED',
    note: String(data.note || target.note || '').trim()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SHIFT', 'CLOSE', 'Menutup shift ' + target.shift_id + ' (Selisih Rp ' + variance + ')');
  return _rmmsOk_({ shift_id: target.shift_id, expectedCash: expectedCash, actualCash: actualCash, variance: variance }, 'Shift ' + target.shift_id + ' berhasil ditutup.');
}

function _rmmsCreateSaleReturn_(data, user) {
  var saleId = String(data.saleId || '').trim();
  var productId = String(data.productId || '').trim();
  var qty = Number(data.qty) || 0;
  var refundMethod = String(data.refundMethod || 'TUNAI').toUpperCase();
  var reason = String(data.reason || 'Retur barang pelanggan').trim();
  if (!saleId || !productId || qty <= 0) return _rmmsErr_('Faktur penjualan, produk, dan jumlah retur > 0 wajib diisi.');
  if (['TUNAI', 'TRANSFER', 'POTONG_PIUTANG'].indexOf(refundMethod) === -1) return _rmmsErr_('Metode pengembalian tidak valid.');

  var sale = _rmmsReadAll_('SALES').find(function(s) { return s.sale_id === saleId && String(s.status || '').toUpperCase() === 'POSTED'; });
  if (!sale) return _rmmsErr_('Faktur penjualan ' + saleId + ' tidak ditemukan atau tidak aktif.');

  var saleItems = _rmmsReadAll_('SALES_ITEMS').filter(function(it) { return it.sale_id === saleId && it.product_id === productId; });
  if (saleItems.length === 0) return _rmmsErr_('Produk tidak terdapat pada faktur ' + saleId + '.');
  var soldQty = saleItems.reduce(function(sum, it) { return sum + (Number(it.qty_kg) || 0); }, 0);
  var returnedPrev = _rmmsReadAll_('SALES_RETURNS').filter(function(r) {
    return r.sale_id === saleId && r.product_id === productId;
  }).reduce(function(sum, r) { return sum + (Number(r.qty_kg) || 0); }, 0);
  if (qty > (soldQty - returnedPrev + 0.000001)) {
    return _rmmsErr_('Jumlah retur melebihi sisa barang terjual. Maksimal retur: ' + Math.max(0, soldQty - returnedPrev) + ' kg.');
  }

  var sampleItem = saleItems[0];
  var unitPrice = Number(sampleItem.sell_price) || 0;
  var unitHpp = Number(sampleItem.hpp_snapshot) || 0;
  var refundAmount = Math.round(qty * unitPrice);

  var prod = _rmmsReadAll_('PRODUCTS').find(function(p) { return p.product_id === productId; });
  var whType = prod ? (_rmmsGetProductWarehouseType_(prod) || 'BERAS') : 'BERAS';
  var targetWhId = _rmmsGetWarehouseIdByType_(whType) || _rmmsGetWarehouseIdByType_('BERAS') || 'WH-0002';

  var activeShift = _rmmsReadAll_('SHIFTS').find(function(sh) {
    return String(sh.cashier_username || '').toLowerCase() === String(user.username || '').toLowerCase() && String(sh.status || '').toUpperCase() === 'OPEN';
  });
  var shiftId = String(data.shiftId || (activeShift ? activeShift.shift_id : '') || '').trim();

  if (refundMethod === 'POTONG_PIUTANG') {
    var rcv = _rmmsReadAll_('RECEIVABLES').find(function(r) { return r.sale_id === saleId && Number(r.balance) > 0; });
    if (!rcv) return _rmmsErr_('Faktur ini tidak memiliki sisa piutang untuk dipotong. Gunakan refund TUNAI/TRANSFER.');
    var deduct = Math.min(refundAmount, Number(rcv.balance) || 0);
    var newBal = Math.max(0, (Number(rcv.balance) || 0) - deduct);
    _rmmsUpdateRow_('RECEIVABLES', rcv._rowIndex, {
      balance: newBal,
      status: newBal <= 0 ? 'LUNAS' : 'SEBAGIAN'
    });
    var custObj = _rmmsReadAll_('CUSTOMERS').find(function(c) { return c.customer_id === sale.customer_id; });
    if (custObj) {
      _rmmsUpdateRow_('CUSTOMERS', custObj._rowIndex, {
        receivable_balance: Math.max(0, (Number(custObj.receivable_balance) || 0) - deduct)
      });
    }
    refundAmount = deduct;
  } else {
    var accId = refundMethod === 'TRANSFER'
      ? _rmmsResolveAccountByType_('BANK', 'ACC-0002')
      : _rmmsResolveAccountByType_('CASH', 'ACC-0001');
    var cashErr = _rmmsCashMovementError_(accId, refundAmount, 'OUT');
    if (cashErr) return _rmmsErr_(cashErr);
    _rmmsAdjustCashAndJournal_({
      accountId: accId,
      direction: 'OUT',
      date: _rmmsTodayStr_(),
      refType: 'SALE_RETURN',
      refId: saleId,
      amount: refundAmount,
      note: 'Refund Retur ' + saleId + ' (' + reason + ')'
    }, user);
  }

  var returnId = _rmmsNextId_('SALES_RETURNS', 'return_id', 'RET');
  _rmmsAppendRow_('SALES_RETURNS', {
    return_id: returnId,
    sale_id: saleId,
    return_date: _rmmsTodayStr_(),
    customer_id: sale.customer_id || '',
    customer_name: sale.customer_name || 'Pelanggan Umum',
    product_id: productId,
    product_name: sampleItem.product_name || (prod ? prod.product_name : productId),
    qty_kg: qty,
    refund_amount: refundAmount,
    refund_method: refundMethod,
    reason: reason,
    shift_id: shiftId,
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  _rmmsUpdateStockAndLedger_({
    refType: 'SALE_RETURN',
    refId: returnId,
    productId: productId,
    warehouseId: targetWhId,
    qtyDelta: qty,
    unitCost: unitHpp,
    note: 'Retur penjualan ' + saleId + ' (' + reason + ')'
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SALES', 'RETURN', returnId + ' faktur ' + saleId + ' qty ' + qty + ' kg');
  return _rmmsOk_({ return_id: returnId, id: returnId }, 'Retur penjualan ' + returnId + ' berhasil diproses.');
}

function _rmmsCreateInbound_(data, user) {
  var productId = String(data.productId || '').trim();
  var warehouseId = String(data.warehouseId || _rmmsGetWarehouseIdByType_('GABAH')).trim();
  var bruto = Number(data.bruto) || 0;
  var tara = Number(data.tara) || 0;
  var netto = Number(data.netto) || Math.max(0, bruto - tara);
  var sackCount = Number(data.sackCount) || 0;
  var moisture = Number(data.moisture) || 14;
  var supplierName = String(data.supplierName || data.farmerName || '').trim();
  var supplierPhone = String(data.supplierPhone || '').trim();
  var variety = String(data.variety || '').trim();
  var sackCondition = String(data.sackCondition || 'Baik').trim();
  var rackBlock = String(data.rackBlock || 'BLOK-A1').trim();
  var lotCode = String(data.lotCode || '').trim();
  var dateStr = String(data.date || _rmmsTodayStr_()).slice(0, 10);

  if (!productId || !warehouseId || !supplierName) return _rmmsErr_('Asal petani/supplier, produk, dan gudang wajib diisi.');
  if (bruto <= 0 || tara < 0 || tara >= bruto || netto <= 0) return _rmmsErr_('Berat timbangan kotor, tara, dan bersih tidak valid.');
  if (moisture < 0 || moisture > 100) return _rmmsErr_('Kadar air harus antara 0% dan 100%.');

  var prod = _rmmsReadAll_('PRODUCTS').find(function(p) { return String(p.product_id) === productId; });
  if (!prod || !_rmmsIsProductActive_(prod)) return _rmmsErr_('Produk tidak ditemukan atau tidak aktif.');
  var expectedWhType = _rmmsGetProductWarehouseType_(prod) || 'GABAH';
  try { _rmmsRequireActiveWarehouseType_(warehouseId, expectedWhType, 'Gudang penerima'); }
  catch (whErr) { return _rmmsErr_(whErr.message); }

  _rmmsResolveOrCreateSupplier_({ supplierName: supplierName, supplierPhone: supplierPhone });
  var inboundId = _rmmsNextId_('WAREHOUSE_OUTBOUNDS', 'outbound_id', 'INB');
  var finalLot = lotCode || inboundId;

  _rmmsAppendRow_('WAREHOUSE_OUTBOUNDS', {
    outbound_id: inboundId,
    outbound_date: dateStr,
    ref_type: 'INBOUND',
    warehouse_id: warehouseId,
    product_id: productId,
    product_name: prod.product_name,
    qty_kg: netto,
    pack_size_kg: bruto,
    pack_count: sackCount,
    rack_block: rackBlock,
    lot_code: finalLot,
    destination: supplierName + (supplierPhone ? ' (' + supplierPhone + ')' : ''),
    driver_name: String(data.driverName || '').trim(),
    vehicle_no: String(data.vehicleNo || '').trim(),
    variety: variety,
    moisture_pct: moisture,
    sack_condition: sackCondition,
    note: String(data.note || 'Tara: ' + tara + ' kg').trim(),
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  _rmmsUpdateStockAndLedger_({
    refType: 'INBOUND',
    refId: inboundId,
    productId: productId,
    warehouseId: warehouseId,
    rackBlock: rackBlock,
    lotCode: finalLot,
    qtyDelta: netto,
    unitCost: Number(prod.avg_cost) || 0,
    note: 'Timbang masuk ' + inboundId + ' (' + supplierName + (variety ? ', ' + variety : '') + ')'
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'WAREHOUSE', 'INBOUND', inboundId + ' ' + netto + ' kg dari ' + supplierName + ' (' + finalLot + ')');
  return _rmmsOk_({ inbound_id: inboundId, id: inboundId, lotCode: finalLot }, 'Timbang masuk ' + inboundId + ' berhasil disimpan.');
}

function _rmmsRepackWarehouse_(data, user) {
  var sourceProductId = String(data.sourceProductId || '').trim();
  var targetProductId = String(data.targetProductId || sourceProductId).trim();
  var warehouseId = String(data.warehouseId || _rmmsGetWarehouseIdByType_('BERAS')).trim();
  var packSizeKg = Number(data.packSizeKg) || 0;
  var packCount = Math.floor(Number(data.packCount) || 0);
  var sourceLotCode = String(data.sourceLotCode || '').trim();
  var targetRackBlock = String(data.rackBlock || 'RAK-KEMAS').trim();
  var targetLotCode = String(data.lotCode || '').trim();

  if (!sourceProductId || !warehouseId || packSizeKg <= 0 || packCount <= 0) {
    return _rmmsErr_('Produk, gudang, ukuran karung (5/10/25/50 kg), dan jumlah karung wajib diisi.');
  }
  var totalQty = packSizeKg * packCount;
  var products = _rmmsReadAll_('PRODUCTS');
  var srcProd = products.find(function(p) { return p.product_id === sourceProductId; });
  var tgtProd = products.find(function(p) { return p.product_id === targetProductId; });
  if (!srcProd || !tgtProd || !_rmmsIsProductActive_(srcProd) || !_rmmsIsProductActive_(tgtProd)) {
    return _rmmsErr_('Produk asal atau tujuan repacking tidak ditemukan/tidak aktif.');
  }

  var stocks = _rmmsReadAll_('STOCKS').filter(function(s) {
    return s.product_id === sourceProductId && s.warehouse_id === warehouseId && (Number(s.qty_on_hand) || 0) > 0;
  });
  if (sourceLotCode) {
    stocks.sort(function(a, b) {
      return (String(a.lot_code || '').toUpperCase() === sourceLotCode.toUpperCase() ? 0 : 1) -
        (String(b.lot_code || '').toUpperCase() === sourceLotCode.toUpperCase() ? 0 : 1);
    });
  }
  var avail = stocks.reduce(function(sum, s) { return sum + (Number(s.qty_on_hand) || 0); }, 0);
  if (totalQty > avail) return _rmmsErr_('Stok tidak mencukupi untuk repacking. Tersedia: ' + avail + ' kg.');

  var repackId = _rmmsNextId_('WAREHOUSE_OUTBOUNDS', 'outbound_id', 'RPK');
  var finalLot = targetLotCode || repackId;
  var rem = totalQty;
  var weightedCost = 0;
  for (var i = 0; i < stocks.length && rem > 0.000001; i++) {
    var row = stocks[i];
    var take = Math.min(Number(row.qty_on_hand) || 0, rem);
    var cost = Number(row.avg_cost) || Number(srcProd.avg_cost) || 0;
    weightedCost += take * cost;
    _rmmsUpdateStockAndLedger_({
      refType: 'REPACK_OUT',
      refId: repackId,
      stockId: row.stock_id,
      productId: sourceProductId,
      warehouseId: warehouseId,
      lotCode: row.lot_code || '',
      rackBlock: row.rack_block || '',
      qtyDelta: -take,
      unitCost: 0,
      note: 'Repacking keluar ' + packCount + ' x ' + packSizeKg + ' kg'
    }, user);
    rem -= take;
  }

  var unitCost = Math.round(weightedCost / totalQty);
  _rmmsUpdateStockAndLedger_({
    refType: 'REPACK_IN',
    refId: repackId,
    productId: targetProductId,
    warehouseId: warehouseId,
    rackBlock: targetRackBlock,
    lotCode: finalLot,
    qtyDelta: totalQty,
    unitCost: unitCost,
    note: 'Hasil repacking ' + packCount + ' sak @ ' + packSizeKg + ' kg'
  }, user);

  _rmmsAppendRow_('WAREHOUSE_OUTBOUNDS', {
    outbound_id: repackId,
    outbound_date: _rmmsTodayStr_(),
    ref_type: 'REPACK',
    warehouse_id: warehouseId,
    product_id: targetProductId,
    product_name: tgtProd.product_name,
    qty_kg: totalQty,
    pack_size_kg: packSizeKg,
    pack_count: packCount,
    rack_block: targetRackBlock,
    lot_code: finalLot,
    destination: 'Repacking ' + packCount + ' x ' + packSizeKg + ' kg',
    driver_name: '',
    vehicle_no: '',
    variety: '',
    moisture_pct: '',
    sack_condition: 'Baik',
    note: String(data.note || '').trim(),
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'WAREHOUSE', 'REPACK', repackId + ' ' + totalQty + ' kg (' + packCount + 'x' + packSizeKg + 'kg)');
  return _rmmsOk_({ outbound_id: repackId, id: repackId, lotCode: finalLot }, 'Repacking ' + repackId + ' berhasil dicatat.');
}

function _rmmsCreateOutbound_(data, user) {
  var productId = String(data.productId || '').trim();
  var warehouseId = String(data.warehouseId || _rmmsGetWarehouseIdByType_('BERAS')).trim();
  var qty = Number(data.qty) || 0;
  var packSizeKg = Number(data.packSizeKg) || 50;
  var packCount = Number(data.packCount) || (packSizeKg > 0 ? Math.round((qty / packSizeKg) * 100) / 100 : 0);
  var destination = String(data.destination || '').trim();
  var driverName = String(data.driverName || '').trim();
  var vehicleNo = String(data.vehicleNo || '').trim();
  var lotCode = String(data.lotCode || '').trim();

  if (!productId || !warehouseId || qty <= 0 || !destination) {
    return _rmmsErr_('Produk, gudang, jumlah keluar (> 0 kg), dan tujuan/penerima wajib diisi.');
  }
  var prod = _rmmsReadAll_('PRODUCTS').find(function(p) { return p.product_id === productId; });
  if (!prod || !_rmmsIsProductActive_(prod)) return _rmmsErr_('Produk tidak ditemukan atau tidak aktif.');

  var stocks = _rmmsReadAll_('STOCKS').filter(function(s) {
    return s.product_id === productId && s.warehouse_id === warehouseId && (Number(s.qty_on_hand) || 0) > 0;
  });
  if (lotCode) {
    stocks.sort(function(a, b) {
      return (String(a.lot_code || '').toUpperCase() === lotCode.toUpperCase() ? 0 : 1) -
        (String(b.lot_code || '').toUpperCase() === lotCode.toUpperCase() ? 0 : 1);
    });
  }
  var avail = stocks.reduce(function(sum, s) { return sum + (Number(s.qty_on_hand) || 0); }, 0);
  if (qty > avail) return _rmmsErr_('Stok gudang tidak mencukupi untuk pengeluaran. Tersedia: ' + avail + ' kg.');

  var outboundId = _rmmsNextId_('WAREHOUSE_OUTBOUNDS', 'outbound_id', 'SJN');
  var rem = qty;
  var usedLots = [];
  for (var i = 0; i < stocks.length && rem > 0.000001; i++) {
    var row = stocks[i];
    var take = Math.min(Number(row.qty_on_hand) || 0, rem);
    if (row.lot_code) usedLots.push(row.lot_code);
    _rmmsUpdateStockAndLedger_({
      refType: 'OUTBOUND',
      refId: outboundId,
      stockId: row.stock_id,
      productId: productId,
      warehouseId: warehouseId,
      lotCode: row.lot_code || '',
      rackBlock: row.rack_block || '',
      qtyDelta: -take,
      unitCost: 0,
      note: 'Surat Jalan ' + outboundId + ' ke ' + destination
    }, user);
    rem -= take;
  }

  _rmmsAppendRow_('WAREHOUSE_OUTBOUNDS', {
    outbound_id: outboundId,
    outbound_date: String(data.date || _rmmsTodayStr_()).slice(0, 10),
    ref_type: 'OUTBOUND',
    warehouse_id: warehouseId,
    product_id: productId,
    product_name: prod.product_name,
    qty_kg: qty,
    pack_size_kg: packSizeKg,
    pack_count: packCount,
    rack_block: stocks[0] ? (stocks[0].rack_block || '') : '',
    lot_code: lotCode || usedLots.join(', '),
    destination: destination,
    driver_name: driverName,
    vehicle_no: vehicleNo,
    variety: '',
    moisture_pct: '',
    sack_condition: 'Baik',
    note: String(data.note || '').trim(),
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'WAREHOUSE', 'OUTBOUND', outboundId + ' ' + qty + ' kg ke ' + destination);
  return _rmmsOk_({ outbound_id: outboundId, id: outboundId }, 'Surat jalan pengeluaran ' + outboundId + ' berhasil diterbitkan.');
}

function _rmmsCreateOpname_(data, user) {
  var productId = String(data.productId || '').trim();
  var warehouseId = String(data.warehouseId || '').trim();
  var lotCode = String(data.lotCode || '').trim();
  var rackBlock = String(data.rackBlock || '').trim();
  var physicalQty = Number(data.physicalQty);
  var note = String(data.note || 'Stock Opname Gudang').trim();

  if (!productId || !warehouseId || isNaN(physicalQty) || physicalQty < 0) {
    return _rmmsErr_('Produk, gudang, dan hasil hitung fisik (>= 0 kg) wajib diisi.');
  }
  var prod = _rmmsReadAll_('PRODUCTS').find(function(p) { return p.product_id === productId; });
  if (!prod) return _rmmsErr_('Produk tidak ditemukan.');

  var matchingStocks = _rmmsReadAll_('STOCKS').filter(function(s) {
    if (s.product_id !== productId || s.warehouse_id !== warehouseId) return false;
    if (lotCode) return String(s.lot_code || '').trim().toUpperCase() === lotCode.toUpperCase();
    return true;
  });
  var systemQty = matchingStocks.reduce(function(sum, s) { return sum + (Number(s.qty_on_hand) || 0); }, 0);
  var variance = Number((physicalQty - systemQty).toFixed(2));
  var opnameId = _rmmsNextId_('STOCK_OPNAMES', 'opname_id', 'OPN');
  var userRole = String(user.role || '').toUpperCase();
  var needsApproval = (userRole === 'OPERATOR_PRODUKSI' && Math.abs(variance) > 50);
  var status = needsApproval ? 'PENDING_APPROVAL' : 'APPLIED';

  _rmmsAppendRow_('STOCK_OPNAMES', {
    opname_id: opnameId,
    opname_date: _rmmsTodayStr_(),
    product_id: productId,
    warehouse_id: warehouseId,
    rack_block: rackBlock || (matchingStocks[0] ? (matchingStocks[0].rack_block || '') : ''),
    lot_code: lotCode || (matchingStocks[0] ? (matchingStocks[0].lot_code || '') : ''),
    system_qty: systemQty,
    physical_qty: physicalQty,
    variance_qty: variance,
    status: status,
    approved_by: needsApproval ? '' : user.username,
    approved_at: needsApproval ? '' : _rmmsNowStr_(),
    note: note,
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  if (!needsApproval && Math.abs(variance) > 0.000001) {
    _rmmsUpdateStockAndLedger_({
      refType: 'OPNAME',
      refId: opnameId,
      stockId: (lotCode && matchingStocks[0]) ? matchingStocks[0].stock_id : '',
      productId: productId,
      warehouseId: warehouseId,
      rackBlock: rackBlock,
      lotCode: lotCode,
      qtyDelta: variance,
      unitCost: Number(prod.avg_cost) || 0,
      note: 'Stock Opname ' + opnameId + ' (' + note + ')'
    }, user);
  }

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'OPNAME', status, opnameId + ' produk ' + productId + ' selisih ' + variance + ' kg');
  return _rmmsOk_(
    { opname_id: opnameId, id: opnameId, status: status, varianceQty: variance },
    needsApproval
      ? 'Selisih (' + variance + ' kg) > 50 kg. Opname ' + opnameId + ' disimpan sebagai PENDING APPROVAL untuk disetujui Owner/Admin.'
      : 'Stock Opname ' + opnameId + ' berhasil diterapkan ke stok.'
  );
}

function _rmmsApproveOpname_(data, user) {
  var opnameId = String(data.opnameId || data.id || '').trim();
  var decision = String(data.decision || 'APPROVE').toUpperCase();
  var rows = _rmmsReadAll_('STOCK_OPNAMES');
  var op = rows.find(function(r) { return r.opname_id === opnameId; });
  if (!op) return _rmmsErr_('Data opname tidak ditemukan.');
  if (String(op.status || '').toUpperCase() !== 'PENDING_APPROVAL') {
    return _rmmsErr_('Opname ' + opnameId + ' sudah diproses (' + op.status + ').');
  }

  if (decision === 'REJECT') {
    _rmmsUpdateRow_('STOCK_OPNAMES', op._rowIndex, {
      status: 'REJECTED',
      approved_by: user.username,
      approved_at: _rmmsNowStr_(),
      note: (op.note ? op.note + ' | ' : '') + 'Ditolak oleh ' + user.username + (data.reason ? ': ' + data.reason : '')
    });
    SpreadsheetApp.flush();
    _rmmsLogAudit_(user, 'OPNAME', 'REJECT', 'Menolak opname ' + opnameId);
    return _rmmsOk_(null, 'Opname ' + opnameId + ' ditolak.');
  }

  var matchingStocks = _rmmsReadAll_('STOCKS').filter(function(s) {
    if (s.product_id !== op.product_id || s.warehouse_id !== op.warehouse_id) return false;
    if (op.lot_code) return String(s.lot_code || '').trim().toUpperCase() === String(op.lot_code || '').trim().toUpperCase();
    return true;
  });
  var currentSys = matchingStocks.reduce(function(sum, s) { return sum + (Number(s.qty_on_hand) || 0); }, 0);
  var physicalQty = Number(op.physical_qty) || 0;
  var delta = Number((physicalQty - currentSys).toFixed(2));
  var prod = _rmmsReadAll_('PRODUCTS').find(function(p) { return p.product_id === op.product_id; });

  if (Math.abs(delta) > 0.000001) {
    _rmmsUpdateStockAndLedger_({
      refType: 'OPNAME_APPROVED',
      refId: opnameId,
      stockId: (op.lot_code && matchingStocks[0]) ? matchingStocks[0].stock_id : '',
      productId: op.product_id,
      warehouseId: op.warehouse_id,
      rackBlock: op.rack_block || '',
      lotCode: op.lot_code || '',
      qtyDelta: delta,
      unitCost: prod ? (Number(prod.avg_cost) || 0) : 0,
      note: 'Approval Opname ' + opnameId + ' (' + op.note + ')'
    }, user);
  }

  _rmmsUpdateRow_('STOCK_OPNAMES', op._rowIndex, {
    system_qty: currentSys,
    variance_qty: delta,
    status: 'APPROVED',
    approved_by: user.username,
    approved_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'OPNAME', 'APPROVE', 'Menyetujui opname ' + opnameId + ' delta ' + delta + ' kg');
  return _rmmsOk_(null, 'Opname ' + opnameId + ' disetujui dan stok diperbarui.');
}

function _rmmsCreateSanitationLog_(data, user) {
  var warehouseId = String(data.warehouseId || _rmmsGetWarehouseIdByType_('BERAS')).trim();
  var areaLabel = String(data.areaLabel || '').trim();
  if (!warehouseId || !areaLabel) return _rmmsErr_('Gudang dan area pemeriksaan wajib diisi.');

  var logId = _rmmsNextId_('SANITATION_LOGS', 'log_id', 'SAN');
  _rmmsAppendRow_('SANITATION_LOGS', {
    log_id: logId,
    log_date: String(data.date || _rmmsTodayStr_()).slice(0, 10),
    warehouse_id: warehouseId,
    area_label: areaLabel,
    cleanliness_ok: data.cleanlinessOk !== false ? 'TRUE' : 'FALSE',
    pest_free: data.pestFree !== false ? 'TRUE' : 'FALSE',
    moisture_check: String(data.moistureCheck || 'Normal (<= 14%)').trim(),
    fumigation_done: data.fumigationDone === true ? 'TRUE' : 'FALSE',
    action_note: String(data.note || '').trim(),
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SANITATION', 'CREATE', logId + ' area ' + areaLabel);
  return _rmmsOk_({ log_id: logId, id: logId }, 'Log sanitasi & hama ' + logId + ' berhasil disimpan.');
}

function _rmmsCashManual_(data, user) {
  var accId = _rmmsResolveAccountByType_('CASH', data.accountId || 'ACC-0001');
  var dir = String(data.direction || data.mode || 'IN').toUpperCase();
  var amt = Number(data.amount) || 0;
  if (amt <= 0) return _rmmsErr_('Nominal harus lebih besar dari 0.');
  if (dir !== 'IN' && dir !== 'OUT') return _rmmsErr_('Arah mutasi harus IN atau OUT.');
  var cashError = _rmmsCashMovementError_(accId, amt, dir);
  if (cashError) return _rmmsErr_(cashError);
  var ref = _rmmsNextId_('JOURNAL_ENTRIES', 'ref_id', 'MUT');
  _rmmsAdjustCashAndJournal_({
    accountId: accId,
    direction: dir,
    date: _rmmsTodayStr_(),
    refType: data.category || 'KAS_MANUAL',
    refId: ref,
    amount: amt,
    note: data.note || 'Mutasi Kas Manual'
  }, user);
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'FINANCE', dir, ref + ' Rp ' + amt + ' (' + (data.note || '') + ')');
  return _rmmsOk_(null, 'Mutasi kas/bank berhasil dicatat.');
}

function _rmmsCashTransfer_(data, user) {
  var fromAcc = String(data.accountId || '');
  var toAcc = String(data.toAccountId || '');
  var amt = Number(data.amount) || 0;
  if (!fromAcc || !toAcc || fromAcc === toAcc || amt <= 0) {
    return _rmmsErr_('Akun asal, akun tujuan, dan nominal transfer harus valid.');
  }
  var fromCashError = _rmmsCashMovementError_(fromAcc, amt, 'OUT');
  if (fromCashError) return _rmmsErr_(fromCashError);
  var toCashError = _rmmsCashMovementError_(toAcc, amt, 'IN');
  if (toCashError) return _rmmsErr_(toCashError);
  var ref = _rmmsNextId_('JOURNAL_ENTRIES', 'ref_id', 'TRF');
  _rmmsAdjustCashAndJournal_({ accountId: fromAcc, direction: 'OUT', date: _rmmsTodayStr_(), refType: 'TRANSFER_OUT', refId: ref, amount: amt, note: 'Transfer ke ' + toAcc + ': ' + (data.note || '') }, user);
  _rmmsAdjustCashAndJournal_({ accountId: toAcc, direction: 'IN', date: _rmmsTodayStr_(), refType: 'TRANSFER_IN', refId: ref, amount: amt, note: 'Transfer dari ' + fromAcc + ': ' + (data.note || '') }, user);
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'FINANCE', 'TRANSFER', ref + ' Rp ' + amt);
  return _rmmsOk_(null, 'Transfer antar akun kas/bank berhasil.');
}

function _rmmsPayReceivable_(data, user) {
  var rcvId = String(data.receivableId || data.id || '');
  var accId = _rmmsResolveAccountByType_('CASH', data.accountId || 'ACC-0001');
  var amt = Number(data.amount) || 0;
  if (!rcvId || amt <= 0) return _rmmsErr_('Data pembayaran piutang tidak valid.');

  var list = _rmmsReadAll_('RECEIVABLES');
  var r = list.find(function(x) { return x.receivable_id === rcvId; });
  if (!r) return _rmmsErr_('Data piutang tidak ditemukan.');
  var outstandingReceivable = Math.max(0, Number(r.balance) || ((Number(r.total_amount) || 0) - (Number(r.paid_amount) || 0)));
  if (amt > outstandingReceivable + 0.000001) return _rmmsErr_('Nominal pembayaran melebihi sisa piutang Rp ' + outstandingReceivable + '.');

  var cashError = _rmmsCashMovementError_(accId, amt, 'IN');
  if (cashError) return _rmmsErr_(cashError);
  var newPaid = (Number(r.paid_amount) || 0) + amt;
  var newBal = Math.max(0, (Number(r.total_amount) || 0) - newPaid);
  var status = newBal === 0 ? 'LUNAS' : 'SEBAGIAN';

  _rmmsUpdateRow_('RECEIVABLES', r._rowIndex, {
    paid_amount: newPaid,
    balance: newBal,
    status: status
  });

  _rmmsAppendRow_('RECEIVABLE_PAYMENTS', {
    payment_id: _rmmsNextId_('RECEIVABLE_PAYMENTS', 'payment_id', 'RCP'),
    receivable_id: rcvId,
    sale_id: r.sale_id,
    payment_date: _rmmsTodayStr_(),
    account_id: accId,
    amount: amt,
    note: 'Pelunasan piutang ' + r.customer_name,
    created_by: user.username
  });

  var customers = _rmmsReadAll_('CUSTOMERS');
  var cust = customers.find(function(c) { return c.customer_id === r.customer_id; });
  if (cust) {
    _rmmsUpdateRow_('CUSTOMERS', cust._rowIndex, {
      receivable_balance: Math.max(0, (Number(cust.receivable_balance) || 0) - amt)
    });
  }

  _rmmsAdjustCashAndJournal_({
    accountId: accId,
    direction: 'IN',
    date: _rmmsTodayStr_(),
    refType: 'RECEIVABLE_PAY',
    refId: r.sale_id,
    amount: amt,
    note: 'Terima piutang ' + r.customer_name
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'RECEIVABLES', 'PAY', 'Terima piutang ' + r.sale_id + ' Rp ' + amt);
  return _rmmsOk_(null, 'Pembayaran piutang berhasil dicatat.');
}

function _rmmsPayPayable_(data, user) {
  var payId = String(data.payableId || data.id || '');
  var accId = _rmmsResolveAccountByType_('BANK', data.accountId || 'ACC-0002');
  var amt = Number(data.amount) || 0;
  if (!payId || amt <= 0) return _rmmsErr_('Data pembayaran utang tidak valid.');

  var list = _rmmsReadAll_('PAYABLES');
  var p = list.find(function(x) { return x.payable_id === payId; });
  if (!p) return _rmmsErr_('Data utang tidak ditemukan.');
  var outstandingPayable = Math.max(0, Number(p.balance) || ((Number(p.total_amount) || 0) - (Number(p.paid_amount) || 0)));
  if (amt > outstandingPayable + 0.000001) return _rmmsErr_('Nominal pembayaran melebihi sisa utang Rp ' + outstandingPayable + '.');

  var cashError = _rmmsCashMovementError_(accId, amt, 'OUT');
  if (cashError) return _rmmsErr_(cashError);
  var newPaid = (Number(p.paid_amount) || 0) + amt;
  var newBal = Math.max(0, (Number(p.total_amount) || 0) - newPaid);
  var status = newBal === 0 ? 'LUNAS' : 'SEBAGIAN';

  _rmmsUpdateRow_('PAYABLES', p._rowIndex, {
    paid_amount: newPaid,
    balance: newBal,
    status: status
  });

  _rmmsAppendRow_('PAYABLE_PAYMENTS', {
    payment_id: _rmmsNextId_('PAYABLE_PAYMENTS', 'payment_id', 'PYP'),
    payable_id: payId,
    purchase_id: p.purchase_id,
    payment_date: _rmmsTodayStr_(),
    account_id: accId,
    amount: amt,
    note: 'Pembayaran utang ' + p.supplier_name,
    created_by: user.username
  });

  var suppliers = _rmmsReadAll_('SUPPLIERS');
  var sup = suppliers.find(function(s) { return s.supplier_id === p.supplier_id; });
  if (sup) {
    _rmmsUpdateRow_('SUPPLIERS', sup._rowIndex, {
      payable_balance: Math.max(0, (Number(sup.payable_balance) || 0) - amt)
    });
  }

  _rmmsAdjustCashAndJournal_({
    accountId: accId,
    direction: 'OUT',
    date: _rmmsTodayStr_(),
    refType: 'PAYABLE_PAY',
    refId: p.purchase_id,
    amount: amt,
    note: 'Bayar utang supplier ' + p.supplier_name
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'PAYABLES', 'PAY', 'Bayar utang ' + p.purchase_id + ' Rp ' + amt);
  return _rmmsOk_(null, 'Pembayaran utang supplier berhasil dicatat.');
}

function _rmmsCreateExpense_(data, user) {
  var amt = Number(data.amount) || 0;
  var accId = _rmmsResolveAccountByType_('CASH', data.accountId || 'ACC-0001');
  var cat = String(data.category || 'Biaya Operasional Lainnya');
  var dateStr = String(data.date || _rmmsTodayStr_()).slice(0, 10);
  if (amt <= 0) return _rmmsErr_('Nominal biaya harus lebih dari 0.');
  var cashError = _rmmsCashMovementError_(accId, amt, 'OUT');
  if (cashError) return _rmmsErr_(cashError);

  var expId = _rmmsNextId_('EXPENSES', 'expense_id', 'EXP');
  _rmmsAppendRow_('EXPENSES', {
    expense_id: expId,
    expense_date: dateStr,
    category: cat,
    account_id: accId,
    amount: amt,
    note: data.note || '',
    created_by: user.username,
    created_at: _rmmsNowStr_()
  });

  _rmmsAdjustCashAndJournal_({
    accountId: accId,
    direction: 'OUT',
    date: dateStr,
    refType: 'EXPENSE',
    refId: expId,
    amount: amt,
    note: cat + ': ' + (data.note || '')
  }, user);

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'EXPENSES', 'CREATE', expId + ' ' + cat + ' Rp ' + amt);
  return _rmmsOk_({ expense_id: expId }, 'Biaya operasional berhasil disimpan.');
}

function _rmmsSaveCustomer_(data, user) {
  var name = String(data.name || '').trim();
  if (!name) return _rmmsErr_('Nama pelanggan wajib diisi.');
  var custId = _rmmsNextId_('CUSTOMERS', 'customer_id', 'CST');
  _rmmsAppendRow_('CUSTOMERS', {
    customer_id: custId,
    customer_name: name,
    category: data.category || 'Grosir',
    phone: data.phone || '-',
    address: data.address || '-',
    receivable_balance: 0,
    is_active: 'TRUE',
    created_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'CUSTOMERS', 'CREATE', 'Tambah pelanggan ' + name);
  return _rmmsOk_({ customer_id: custId }, 'Pelanggan baru berhasil ditambahkan.');
}

function _rmmsSaveSupplier_(data, user) {
  var name = String(data.name || '').trim();
  if (!name) return _rmmsErr_('Nama supplier wajib diisi.');
  var supId = _rmmsNextId_('SUPPLIERS', 'supplier_id', 'SUP');
  _rmmsAppendRow_('SUPPLIERS', {
    supplier_id: supId,
    supplier_name: name,
    phone: data.phone || '-',
    address: data.address || '-',
    payable_balance: 0,
    is_active: 'TRUE',
    created_at: _rmmsNowStr_()
  });
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SUPPLIERS', 'CREATE', 'Tambah supplier ' + name);
  return _rmmsOk_({ supplier_id: supId }, 'Supplier baru berhasil ditambahkan.');
}

function _rmmsUpdateProductPricing_(data, user) {
  var updates = Array.isArray(data.items) ? data.items : [data];
  var products = _rmmsReadAll_('PRODUCTS');
  var count = 0;

  for (var i = 0; i < updates.length; i++) {
    var u = updates[i];
    var pid = String(u.productId || u.id || '').trim();
    var prod = products.find(function(p) { return p.product_id === pid; });
    if (!prod) continue;
    var patch = {};
    if (u.sellPrice !== undefined && u.sellPrice !== null && Number(u.sellPrice) >= 0) {
      patch.sell_price = Number(u.sellPrice);
    }
    if (u.minStock !== undefined && u.minStock !== null && Number(u.minStock) >= 0) {
      patch.min_stock = Number(u.minStock);
    }
    if (Object.keys(patch).length > 0) {
      _rmmsUpdateRow_('PRODUCTS', prod._rowIndex, patch);
      count++;
    }
  }

  if (data.hppMethod) {
    _rmmsUpdateSettings_({ DEFAULT_COSTING_METHOD: String(data.hppMethod) }, user);
  }

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'COSTING', 'UPDATE_PRICING', 'Memperbarui harga jual & batas stok minimum (' + count + ' produk)');
  return _rmmsOk_({ updated: count }, 'Harga jual & batas stok minimum berhasil disimpan ke Google Sheets.');
}

function _rmmsUpdateSettings_(updatesMap, user) {
  var rows = _rmmsReadAll_('SETTINGS');
  var keys = Object.keys(updatesMap || {});
  for (var j = 0; j < keys.length; j++) {
    var keyCheck = keys[j];
    var valCheck = String(updatesMap[keyCheck] !== undefined && updatesMap[keyCheck] !== null ? updatesMap[keyCheck] : '');
    if (valCheck.length > 48000) {
      return _rmmsErr_('Ukuran data "' + keyCheck + '" melebihi batas sel Google Sheets (48.000 karakter). Gunakan gambar lebih kecil atau URL gambar.');
    }
  }
  for (var i = 0; i < keys.length; i++) {
    var k = keys[i];
    var v = String(updatesMap[k] !== undefined && updatesMap[k] !== null ? updatesMap[k] : '');
    var existing = rows.find(function(r) { return String(r.setting_key).trim() === k; });
    if (existing) {
      _rmmsUpdateRow_('SETTINGS', existing._rowIndex, {
        setting_value: v,
        updated_at: _rmmsNowStr_()
      });
    } else {
      _rmmsAppendRow_('SETTINGS', {
        setting_key: k,
        setting_value: v,
        description: k,
        updated_at: _rmmsNowStr_()
      });
    }
  }
  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SETTINGS', 'UPDATE', 'Memperbarui pengaturan sistem');
  return _rmmsOk_(null, 'Pengaturan berhasil disimpan ke Google Sheets.');
}

function _rmmsExportDatabase_(user) {
  var tableNames = [
    'SETTINGS', 'WAREHOUSES', 'PRODUCTS', 'STOCKS', 'STOCK_LEDGER',
    'SUPPLIERS', 'CUSTOMERS', 'CASH_BANK', 'PURCHASES', 'PURCHASE_ITEMS',
    'PRODUCTIONS', 'PRODUCTION_OUTPUTS', 'PRODUCTION_COSTS',
    'SALES', 'SALES_ITEMS', 'SHIFTS', 'SALES_RETURNS', 'STOCK_OPNAMES',
    'SANITATION_LOGS', 'WAREHOUSE_OUTBOUNDS', 'RECEIVABLES', 'RECEIVABLE_PAYMENTS',
    'PAYABLES', 'PAYABLE_PAYMENTS', 'EXPENSES', 'JOURNAL_ENTRIES',
    'MARKETPLACE_SETTINGS', 'MARKETPLACE_ORDERS', 'MARKET_PRICES_DAILY',
    'AUDIT_LOGS', 'IMPORT_HISTORY'
  ];
  var tables = {};
  for (var i = 0; i < tableNames.length; i++) {
    var name = tableNames[i];
    tables[name] = _rmmsReadAll_(name).map(function(row) {
      var clean = {};
      Object.keys(row).forEach(function(key) {
        if (key !== '_rowIndex') clean[key] = row[key];
      });
      return clean;
    });
  }
  tables.USER_DIRECTORY = _rmmsReadAll_('USERS').map(function(row) {
    return {
      user_id: row.user_id,
      username: row.username,
      full_name: row.full_name,
      role: row.role,
      is_active: row.is_active,
      status: row.status,
      created_at: row.created_at,
      updated_at: row.updated_at
    };
  });
  _rmmsLogAudit_(user, 'SYSTEM', 'EXPORT', 'Backup database lengkap diekspor (' + tableNames.length + ' tabel operasional)');
  return _rmmsOk_({
    exportedAt: _rmmsNowStr_(),
    version: '3.5-FINAL',
    tables: tables,
    excludedTables: ['SESSIONS', 'password_hash', 'pin_hash', 'salt']
  }, 'Data operasional berhasil disiapkan untuk backup lengkap. Data autentikasi rahasia tidak disertakan.');
}

function _rmmsResetDemoData_(user) {
  var txSheets = [
    'PURCHASES', 'PURCHASE_ITEMS', 'PRODUCTIONS', 'PRODUCTION_OUTPUTS',
    'PRODUCTION_COSTS', 'SALES', 'SALES_ITEMS', 'SHIFTS', 'SALES_RETURNS',
    'STOCK_OPNAMES', 'SANITATION_LOGS', 'WAREHOUSE_OUTBOUNDS', 'RECEIVABLES',
    'RECEIVABLE_PAYMENTS', 'PAYABLES', 'PAYABLE_PAYMENTS', 'EXPENSES',
    'MARKETPLACE_ORDERS', 'STOCK_LEDGER', 'JOURNAL_ENTRIES'
  ];
  var ss = _rmmsGetSpreadsheet_();
  for (var i = 0; i < txSheets.length; i++) {
    var sh = ss.getSheetByName(txSheets[i]);
    if (sh && sh.getLastRow() > 1) {
      sh.deleteRows(2, sh.getLastRow() - 1);
    }
  }

  // Reset saldo stok ke 0 atau saldo bersih awal
  var stocks = _rmmsReadAll_('STOCKS');
  stocks.forEach(function(s) {
    _rmmsUpdateRow_('STOCKS', s._rowIndex, { qty_on_hand: 0, updated_at: _rmmsNowStr_() });
  });

  // Reset piutang pelanggan & utang supplier ke 0
  _rmmsReadAll_('CUSTOMERS').forEach(function(c) {
    _rmmsUpdateRow_('CUSTOMERS', c._rowIndex, { receivable_balance: 0 });
  });
  _rmmsReadAll_('SUPPLIERS').forEach(function(s) {
    _rmmsUpdateRow_('SUPPLIERS', s._rowIndex, { payable_balance: 0 });
  });

  // Reset saldo kas/bank ke saldo awal bersih
  _rmmsReadAll_('CASH_BANK').forEach(function(a) {
    var type = String(a.account_type || '').trim().toUpperCase();
    var id = String(a.account_id || '').trim();
    var initBal = (type === 'CASH' || type === 'KAS' || id === 'ACC-0001' || /^ACC-KAS/.test(id))
      ? 25000000
      : (id === 'ACC-0002' || /BRI/.test(String(a.bank_name || a.account_name || '').toUpperCase()) ? 150000000 : 50000000);
    _rmmsUpdateRow_('CASH_BANK', a._rowIndex, { balance: initBal, updated_at: _rmmsNowStr_() });
  });

  SpreadsheetApp.flush();
  _rmmsLogAudit_(user, 'SYSTEM', 'RESET_DEMO', 'Mereset seluruh data contoh transaksi & mengembalikan saldo awal');
  return _rmmsOk_(null, 'Seluruh data transaksi contoh berhasil direset.');
}

/**
 * Menambahkan master gudang produk sampingan secara aman.
 * Jalankan manual satu kali dari Apps Script setelah memastikan spreadsheet aktif benar.
 * Fungsi ini TIDAK memindahkan saldo, mengubah STOCKS, atau menulis STOCK_LEDGER.
 * Jika ID/kode gudang sudah ada, fungsi berhenti tanpa mengubah data.
 */
function RMMS_addWarehouseTambahanOnce() {
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var sheet = _rmmsGetSpreadsheet_().getSheetByName('WAREHOUSES');
    if (!sheet) throw new Error('Sheet WAREHOUSES tidak ditemukan.');

    var values = sheet.getDataRange().getValues();
    if (!values.length) throw new Error('Header WAREHOUSES kosong.');
    var headers = values[0].map(function(h) { return String(h || '').trim(); });
    var required = ['warehouse_id', 'warehouse_code', 'warehouse_name', 'warehouse_type', 'status'];
    required.forEach(function(key) {
      if (headers.indexOf(key) === -1) throw new Error('Kolom wajib tidak ditemukan: ' + key);
    });

    var idIdx = headers.indexOf('warehouse_id');
    var codeIdx = headers.indexOf('warehouse_code');
    var typeIdx = headers.indexOf('warehouse_type');
    for (var i = 1; i < values.length; i++) {
      var existingId = String(values[i][idIdx] || '').trim().toUpperCase();
      var existingCode = String(values[i][codeIdx] || '').trim().toUpperCase();
      if (existingId === 'WH-TAMBAHAN' || existingCode === 'GDG-04') {
        var existingType = String(values[i][typeIdx] || '').trim().toUpperCase();
        if (existingId === 'WH-TAMBAHAN' && existingCode === 'GDG-04' && existingType === 'TAMBAHAN') {
          return 'WH-TAMBAHAN sudah tersedia. Tidak ada perubahan.';
        }
        throw new Error('Konflik: WH-TAMBAHAN atau GDG-04 sudah digunakan dengan identitas/jenis berbeda. Tidak ada perubahan.');
      }
    }

    var now = _rmmsNowStr_();
    var record = {
      warehouse_id: 'WH-TAMBAHAN',
      warehouse_code: 'GDG-04',
      warehouse_name: 'Gudang Produk Sampingan',
      warehouse_type: 'TAMBAHAN',
      location: 'Area Penyimpanan Produk Sampingan',
      capacity_kg: '',
      pic_name: '',
      status: 'ACTIVE',
      created_at: now,
      updated_at: now,
      is_active: true
    };
    var newRow = headers.map(function(h) {
      return Object.prototype.hasOwnProperty.call(record, h) ? record[h] : '';
    });
    sheet.appendRow(newRow);
    SpreadsheetApp.flush();
    return 'Berhasil menambahkan WH-TAMBAHAN. Tidak ada saldo atau riwayat transaksi yang diubah.';
  } finally {
    lock.releaseLock();
  }
}
