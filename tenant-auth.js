// tenant-auth.js - Bộ lõi Multi-Tenant & Kiểm tra License cho HTSOFT POS
(function () {
  const STORAGE_TENANT = 'htpos_tenant_id';
  const STORAGE_KEY = 'htpos_license_key';
  const STORAGE_NAME = 'htpos_customer_name';

  window.getTenantId = function () {
    return (localStorage.getItem(STORAGE_TENANT) || '').trim().toLowerCase();
  };

  window.getLicenseKey = function () {
    return (localStorage.getItem(STORAGE_KEY) || '').trim().toUpperCase();
  };

  window.getCustomerName = function () {
    return localStorage.getItem(STORAGE_NAME) || 'HTSOFT POS';
  };

  // Hàm thay thế cho db.ref(...) để cô lập dữ liệu theo từng khách hàng
  window.tenantRef = function (subPath = '') {
    const tid = window.getTenantId();
    if (!tid) throw new Error('Chưa kích hoạt mã khách hàng (tenantId).');
    const cleanPath = subPath.replace(/^\/+/, '');
    return cleanPath ? db.ref(`tenants/${tid}/${cleanPath}`) : db.ref(`tenants/${tid}`);
  };

  // Xác thực key trực tuyến với Firebase
  window.verifyLicenseOnline = async function (inputKey) {
    const key = (inputKey || window.getLicenseKey()).trim().toUpperCase();
    if (!key) return { ok: false, message: 'Vui lòng nhập License Key.' };

    const snap = await db.ref(`licenses/${key}`).once('value');
    if (!snap.exists()) {
      return { ok: false, message: 'Key bản quyền không tồn tại.' };
    }

    const data = snap.val();
    if (data.status !== 'active') {
      return { ok: false, message: 'Tài khoản đã bị khóa. Vui lòng liên hệ HTSOFT.' };
    }
    if (data.expiresAt && data.expiresAt < Date.now()) {
      return { ok: false, message: 'Key bản quyền đã hết hạn. Vui lòng gia hạn để tiếp tục.' };
    }

    localStorage.setItem(STORAGE_TENANT, data.tenantId);
    localStorage.setItem(STORAGE_KEY, data.key);
    localStorage.setItem(STORAGE_NAME, data.customerName || data.tenantId);

    return { ok: true, data };
  };

  window.logoutTenant = function () {
    if (!confirm('Bạn muốn đổi mã khách hàng / đăng xuất khỏi bản quyền hiện tại?')) return;
    localStorage.removeItem(STORAGE_TENANT);
    localStorage.removeItem(STORAGE_KEY);
    localStorage.removeItem(STORAGE_NAME);
    window.location.href = 'login.html';
  };

  // Tự động kiểm tra khi mở trang POS
  window.requireActiveTenant = async function () {
    const key = window.getLicenseKey();
    const tid = window.getTenantId();
    if (!key || !tid) {
      window.location.href = 'login.html';
      return false;
    }
    const res = await window.verifyLicenseOnline(key);
    if (!res.ok) {
      alert(res.message);
      localStorage.removeItem(STORAGE_KEY);
      window.location.href = 'login.html';
      return false;
    }
    return true;
  };
})();