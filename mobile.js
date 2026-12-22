// ================= CẤU HÌNH FIREBASE =================
const firebaseConfig = {
    apiKey: "AIzaSyBRBmBrITpu5HSUdrpSpOuRGlTyC_7cgK0",
    authDomain: "db-homespos.firebaseapp.com",
    databaseURL: "https://db-homespos-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "db-homespos",
    storageBucket: "db-homespos.firebasestorage.app",
    messagingSenderId: "667720631249",
    appId: "1:667720631249:web:c7156246920339a4c3d6f0",
    measurementId: "G-RZR59RB9XQ"
};

if (!firebase.apps.length) {
    firebase.initializeApp(firebaseConfig);
}
const db = firebase.database();

function cafeApp() {
    const getTodayStr = () => new Date().toLocaleDateString('en-CA');

    return {
        // ================= MULTI-TENANT & LICENSE =================
        tenantId: localStorage.getItem('cukcuk_mobile_tenant') || '',
        licenseInfo: null,
        licenseStatus: 'unknown', // 'active' | 'expiring' | 'expired' | 'locked'
        licenseDaysLeft: null,
        showExpiryAlertModal: false,
        expiryWarningDismissed: false,
        _listenersAttached: false,

        tRef(path = '') {
            if (!this.tenantId) return db.ref('__unassigned__/' + path);
            return db.ref(path ? `${this.tenantId}/${path}` : this.tenantId);
        },

        get licenseExpiryDateText() {
            if (!this.licenseInfo || !this.licenseInfo.expiredAt) return '-';
            return new Date(Number(this.licenseInfo.expiredAt)).toLocaleDateString('vi-VN');
        },

        dismissExpiryWarning() {
            this.showExpiryAlertModal = false;
            this.expiryWarningDismissed = true;
        },

        requestLicenseRenewal() {
            const code = (this.licenseInfo?.code || this.tenantId || '').toUpperCase();
            const store = this.licenseInfo?.storeName || this.storeSettings.storeName || '';
            const msg = `Chào Admin, tôi cần gia hạn bản quyền HTSOFT POS:\n• Mã quán: ${code}\n• Tên quán: ${store}\n• Hạn hiện tại: ${this.licenseExpiryDateText}`;
            if (navigator.clipboard) {
                navigator.clipboard.writeText(msg).catch(() => {});
            }
            alert('Đã sao chép thông tin yêu cầu gia hạn!\nBạn có thể dán và gửi qua Zalo/Hotline hỗ trợ để được kích hoạt nhanh.');
        },

        // ================= NAVIGATION & TAB =================
        currentTab: 'tables',
        posSubView: 'order_details',
        showMoreMenu: false,
        searchQuery: '',
        selectedAreaFilter: 'Tất cả',
        activeCategory: 'Tất cả',
        categories: ['Tất cả', 'Café', 'Trà', 'Nước ngọt', 'Đồ ăn'],
        tabs: [
            { id: 'pos', name: 'Order POS', icon: 'fa-solid fa-cash-register' },
            { id: 'tables', name: 'Sơ đồ bàn', icon: 'fa-solid fa-chair' },
            { id: 'history_orders', name: 'Lịch sử HĐ', icon: 'fa-solid fa-clock-rotate-left' },
            { id: 'cashflow', name: 'Sổ quỹ', icon: 'fa-solid fa-wallet' },
            { id: 'reports', name: 'Báo cáo', icon: 'fa-solid fa-chart-pie' }
        ],
        areas: ['Tầng trệt', 'Sân thượng', 'Phòng máy lạnh'],
        tables: [],
        menuItems: [],

        // ================= TÀI KHOẢN & PHÂN QUYỀN =================
        currentUser: JSON.parse(localStorage.getItem('cukcuk_mobile_user') || 'null'),
        loginForm: {
            tenantCode: (localStorage.getItem('cukcuk_mobile_tenant') || '').toUpperCase(),
            username: '',
            pin: ''
        },
        staffList: [],
        showStaffModal: false,
        isEditingStaff: false,
        staffForm: { id: null, name: '', role: 'Thu ngân', phone: '', username: '', pin: '1234' },

        currentShift: JSON.parse(localStorage.getItem('cukcuk_mobile_shift') || 'null'),
        showOpenShiftModal: false,
        showCloseShiftModal: false,
        openShiftForm: { initialCash: 500000, shiftName: 'Ca Sáng (06:00 - 14:00)', note: '' },
        closeShiftForm: { actualCash: 0, note: '' },

        // ================= BÁO CÁO NÂNG CAO =================
        reportsSubTab: 'overview',
        reportStartDate: getTodayStr(),
        reportEndDate: getTodayStr(),

        setReportDateFilter(type) {
            const today = new Date();
            if (type === 'today') {
                const d = today.toLocaleDateString('en-CA');
                this.reportStartDate = d;
                this.reportEndDate = d;
            } else if (type === 'yesterday') {
                const y = new Date(today);
                y.setDate(today.getDate() - 1);
                const yd = y.toLocaleDateString('en-CA');
                this.reportStartDate = yd;
                this.reportEndDate = yd;
            } else if (type === 'this_month') {
                const firstDay = new Date(today.getFullYear(), today.getMonth(), 1).toLocaleDateString('en-CA');
                this.reportStartDate = firstDay;
                this.reportEndDate = today.toLocaleDateString('en-CA');
            } else if (type === 'all') {
                this.reportStartDate = '';
                this.reportEndDate = '';
            }
        },

        get reportFilteredOrders() {
            let list = [...this.ordersList];
            if (this.reportStartDate) {
                const startTs = new Date(this.reportStartDate + 'T00:00:00').getTime();
                list = list.filter(o => o.timestamp && new Date(o.timestamp).getTime() >= startTs);
            }
            if (this.reportEndDate) {
                const endTs = new Date(this.reportEndDate + 'T23:59:59').getTime();
                list = list.filter(o => o.timestamp && new Date(o.timestamp).getTime() <= endTs);
            }
            return list;
        },

        get reportByItems() {
            const itemMap = {};
            this.reportFilteredOrders.forEach(order => {
                (order.items || []).forEach(it => {
                    if (!itemMap[it.name]) {
                        itemMap[it.name] = { name: it.name, qty: 0, revenue: 0 };
                    }
                    itemMap[it.name].qty += Number(it.qty || 0);
                    itemMap[it.name].revenue += (Number(it.price || 0) * Number(it.qty || 0));
                });
            });
            return Object.values(itemMap).sort((a, b) => b.qty - a.qty);
        },

        get reportByStaff() {
            const staffMap = {};
            this.reportFilteredOrders.forEach(order => {
                const cashier = order.cashier || 'Thu ngân';
                if (!staffMap[cashier]) {
                    staffMap[cashier] = { name: cashier, orderCount: 0, totalRevenue: 0 };
                }
                staffMap[cashier].orderCount++;
                staffMap[cashier].totalRevenue += Number(order.total || 0);
            });
            return Object.values(staffMap).sort((a, b) => b.totalRevenue - a.totalRevenue);
        },

        get reportByTables() {
            const tableMap = {};
            this.reportFilteredOrders.forEach(order => {
                const tblKey = order.table || 'Khách mang về';
                if (!tableMap[tblKey]) {
                    tableMap[tblKey] = { name: tblKey, area: order.area || 'Chung', orderCount: 0, revenue: 0 };
                }
                tableMap[tblKey].orderCount++;
                tableMap[tblKey].revenue += Number(order.total || 0);
            });
            return Object.values(tableMap).sort((a, b) => b.revenue - a.revenue);
        },

        get reportByPaymentMethods() {
            const payMap = {
                'Tiền mặt': { name: 'Tiền mặt', count: 0, amount: 0, icon: 'fa-solid fa-money-bill-wave', color: 'text-emerald-600' },
                'Chuyển khoản': { name: 'Chuyển khoản', count: 0, amount: 0, icon: 'fa-solid fa-qrcode', color: 'text-[#0072bc]' }
            };
            this.reportFilteredOrders.forEach(o => {
                const method = o.paymentMethod === 'Chuyển khoản' ? 'Chuyển khoản' : 'Tiền mặt';
                payMap[method].count++;
                payMap[method].amount += Number(o.total || 0);
            });
            return Object.values(payMap);
        },

        get reportByHourly() {
            const hours = Array.from({ length: 24 }, (_, i) => ({
                hour: `${String(i).padStart(2, '0')}:00 - ${String(i).padStart(2, '0')}:59`,
                orderCount: 0,
                revenue: 0
            }));
            this.reportFilteredOrders.forEach(o => {
                if (o.timestamp) {
                    const h = new Date(o.timestamp).getHours();
                    if (hours[h]) {
                        hours[h].orderCount++;
                        hours[h].revenue += Number(o.total || 0);
                    }
                }
            });
            return hours.filter(h => h.orderCount > 0);
        },

        // ================= BỘ LỌC NGÀY HÓA ĐƠN =================
        historyStartDate: getTodayStr(),
        historyEndDate: getTodayStr(),

        setHistoryDateFilter(type) {
            const today = new Date();
            if (type === 'today') {
                const d = today.toLocaleDateString('en-CA');
                this.historyStartDate = d;
                this.historyEndDate = d;
            } else if (type === 'yesterday') {
                const y = new Date(today);
                y.setDate(today.getDate() - 1);
                const yd = y.toLocaleDateString('en-CA');
                this.historyStartDate = yd;
                this.historyEndDate = yd;
            } else if (type === 'all') {
                this.historyStartDate = '';
                this.historyEndDate = '';
            }
        },

        // ================= BỘ LỌC NGÀY SỔ QUỸ =================
        cashFlowStartDate: getTodayStr(),
        cashFlowEndDate: getTodayStr(),

        setCashFlowDateFilter(type) {
            const today = new Date();
            if (type === 'today') {
                const d = today.toLocaleDateString('en-CA');
                this.cashFlowStartDate = d;
                this.cashFlowEndDate = d;
            } else if (type === 'yesterday') {
                const y = new Date(today);
                y.setDate(today.getDate() - 1);
                const yd = y.toLocaleDateString('en-CA');
                this.cashFlowStartDate = yd;
                this.cashFlowEndDate = yd;
            } else if (type === 'all') {
                this.cashFlowStartDate = '';
                this.cashFlowEndDate = '';
            }
        },

        // ================= MODAL ĐỔI BÀN =================
        showMoveModal: false,
        targetTableId: '',

        // ================= ĐƠN KHÁCH GỌI =================
        pendingCustomerOrders: [],
        showCustomerOrderModal: false,

        // ================= BÁN HÀNG & ORDER POS =================
        ordersList: [],
        promotionsList: [],
        selectedTable: null,
        tableOrders: {},
        currentOrder: { items: [] },
        discountPercent: 0,
        discountAmount: 0,
        discountType: 'percent',
        surcharge: 0,
        paymentMethod: 'Tiền mặt',
        orderNote: '',
        customerGivenMoney: 0,
        showPaymentModal: false,
        showBillModal: false,
        selectedBillToView: null,
        showBillDetailModal: false,

        // ================= MODAL CHỌN MỨC GIÁ / SIZE =================
        showVariantModal: false,
        selectingVariantItem: null,

        // ================= GHI CHÚ MÓN =================
        showItemNoteModal: false,
        editingItemNoteIndex: null,
        itemNoteText: '',
        quickNoteTags: ['Ít đá', 'Không đá', 'Ít ngọt', 'Nhiều sữa', 'Đá riêng', 'Mang về', 'Nóng'],

        openItemNoteModal(index) {
            this.editingItemNoteIndex = index;
            const item = this.currentOrder.items[index];
            this.itemNoteText = item && item.note ? item.note : '';
            this.showItemNoteModal = true;
        },

        toggleQuickNoteTag(tag) {
            let parts = (this.itemNoteText || '')
                .split(',')
                .map(s => s.trim())
                .filter(Boolean);
            const idx = parts.findIndex(p => p.toLowerCase() === tag.toLowerCase());
            if (idx > -1) {
                parts.splice(idx, 1);
            } else {
                parts.push(tag);
            }
            this.itemNoteText = parts.join(', ');
        },

        saveItemNote() {
            if (this.editingItemNoteIndex === null || !this.currentOrder.items[this.editingItemNoteIndex]) return;
            this.currentOrder.items[this.editingItemNoteIndex].note = (this.itemNoteText || '').trim();
            if (this.selectedTable) {
                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            }
            this.showItemNoteModal = false;
            this.editingItemNoteIndex = null;
        },

        // ================= SỔ QUỸ THU CHI =================
        cashFlowList: [],
        showCashFlowModal: false,
        isEditingCashFlow: false,
        cashFlowForm: {
            id: null,
            type: 'CHI',
            category: 'Tiền điện/nước/mạng',
            amount: 0,
            recipient: '',
            note: '',
            paymentMethod: 'Tiền mặt'
        },
        expenseCategories: [
            'Tiền điện/nước/mạng', 'Mặt bằng', 'Mua nguyên vật liệu ngoài',
            'Lương/Thưởng nhân viên', 'Sửa chữa/Bảo trì thiết bị',
            'Văn phòng phẩm/Vật dụng quán', 'Chi phí marketing/Quảng cáo', 'Chi phí khác'
        ],
        incomeCategories: [
            'Thu tiền bán hàng POS', 'Thu hoàn tiền / Chiết khấu NCC',
            'Thu thanh lý đồ dùng/phế liệu', 'Chủ quán nộp tiền vào quỹ', 'Thu nhập khác'
        ],

        // ================= CÀI ĐẶT THÔNG TIN QUÁN =================
        storeSettings: {
            storeName: 'HTSOFT POS',
            address: '41/2 Đinh Tiên Hoàng, Đà Lạt',
            phone: '0906.255.788',
            paperSize: '80mm',
            showQrPayment: true,
            bankCode: 'MB',
            bankAccount: '0972023222',
            bankAccountName: 'HOMES COFFEE',
            telegramBotToken: '',
            telegramChatId: '',
            enableTelegramNotify: true
        },

        // ================= KHỞI TẠO DỮ LIỆU REALTIME =================
        init() {
            if (this.tenantId && this.currentUser) {
                this.attachTenantListeners();
                this.attachLicenseListener(this.tenantId);
            }
        },

        detachTenantListeners() {
            if (this.tenantId) {
                const paths = ['menu', 'tables', 'areas', 'categories', 'promotions', 'settings', 'settings/store', 'pendingOrders', 'tableOrders', 'orders', 'cashFlow', 'staff'];
                paths.forEach(p => {
                    try { this.tRef(p).off(); } catch (e) {}
                });
            }
            try {
                const code = (this.licenseInfo?.code || this.tenantId || '').toUpperCase();
                if (code) db.ref('licenses/' + code).off();
            } catch (e) {}
            this._listenersAttached = false;
        },

        attachLicenseListener(rawCode) {
            const code = (rawCode || this.tenantId || '').toUpperCase();
            if (!code) return;
            try { db.ref('licenses/' + code).off(); } catch (e) {}

            db.ref('licenses/' + code).on('value', snap => {
                const lic = snap.val();
                if (!lic) {
                    this.licenseStatus = 'locked';
                    this.licenseInfo = null;
                    return;
                }
                this.licenseInfo = { code, ...lic };
                const now = Date.now();
                const exp = Number(lic.expiredAt || 0);
                const diffDays = exp ? Math.ceil((exp - now) / 86400000) : 9999;
                this.licenseDaysLeft = diffDays;

                if (lic.status !== 'active') {
                    this.licenseStatus = 'locked';
                } else if (exp && exp <= now) {
                    this.licenseStatus = 'expired';
                } else if (diffDays <= 15) {
                    this.licenseStatus = 'expiring';
                    if (!this.expiryWarningDismissed) {
                        this.showExpiryAlertModal = true;
                    }
                } else {
                    this.licenseStatus = 'active';
                    this.showExpiryAlertModal = false;
                }
            });
        },

        attachTenantListeners() {
            if (!this.tenantId) return;
            this.detachTenantListeners();
            this._listenersAttached = true;

            this.tRef('menu').on('value', snap => {
                const d = snap.val();
                this.menuItems = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.tRef('tables').on('value', snap => {
                const d = snap.val();
                this.tables = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.tRef('areas').on('value', snap => {
                const d = snap.val();
                if (d) this.areas = d;
            });

            this.tRef('categories').on('value', snap => {
                const d = snap.val();
                if (d && Array.isArray(d)) this.categories = ['Tất cả', ...d.filter(c => c !== 'Tất cả')];
            });

            this.tRef('promotions').on('value', snap => {
                const d = snap.val();
                this.promotionsList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.tRef('settings').on('value', snap => {
                const d = snap.val();
                if (d) {
                    const merged = d.store ? { ...d, ...d.store } : d;
                    this.storeSettings = { ...this.storeSettings, ...merged };
                }
            });

            this.tRef('pendingOrders').on('value', snap => {
                const d = snap.val();
                if (d) {
                    this.pendingCustomerOrders = Object.keys(d).map(k => ({ key: k, ...d[k] })).filter(o => o.status === 'pending');
                    if (this.pendingCustomerOrders.length > 0) {
                        try {
                            new Audio('https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3').play();
                        } catch (e) {}
                    }
                } else {
                    this.pendingCustomerOrders = [];
                }
            });

            this.tRef('tableOrders').on('value', snap => {
                this.tableOrders = snap.val() || {};
                if (this.selectedTable) {
                    this.currentOrder.items = this.tableOrders[this.selectedTable.id] || [];
                }
            });

            this.tRef('orders').on('value', snap => {
                const d = snap.val();
                this.ordersList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.tRef('cashFlow').on('value', snap => {
                const d = snap.val();
                this.cashFlowList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })).reverse() : [];
            });

            this.tRef('staff').on('value', snap => {
                const d = snap.val();
                this.staffList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });
        },

        // ================= LOGIC PHÂN QUYỀN TÀI KHOẢN =================
        hasPermission(allowedRoles = []) {
            if (!this.currentUser) return false;
            if (this.currentUser.role === 'Quản lý' || this.currentUser.username === 'admin') return true;
            return allowedRoles.includes(this.currentUser.role);
        },

        switchTab(tabId) {
            if (tabId === 'reports' && !this.hasPermission(['Quản lý'])) {
                alert('Chức năng Báo cáo chỉ dành cho Quản lý!');
                return;
            }
            if ((tabId === 'history_orders' || tabId === 'cashflow') && !this.hasPermission(['Quản lý', 'Thu ngân'])) {
                alert('Chức năng này chỉ dành cho Thu ngân và Quản lý!');
                return;
            }
            this.currentTab = tabId;
        },

        openReportSubTab(subTabName) {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chức năng Báo cáo chỉ dành cho Quản lý!');
                return;
            }
            this.reportsSubTab = subTabName;
            this.currentTab = 'reports';
            this.showMoreMenu = false;
        },

        async login() {
            const rawCode = (this.loginForm.tenantCode || '').trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
            const u = (this.loginForm.username || '').trim().toLowerCase();
            const p = String(this.loginForm.pin || '').trim();

            if (!rawCode) {
                alert('Vui lòng nhập Mã cửa hàng / Key!');
                return;
            }
            if (!u || !p) {
                alert('Vui lòng nhập tên tài khoản và mã PIN!');
                return;
            }

            const isSuperAdmin = (u === 'tvb' && p === '777999');

            try {
                // 1. Kiểm tra bản quyền tại node licenses/{CODE_IN_HOA}
                const licSnap = await db.ref('licenses/' + rawCode).once('value');
                const lic = licSnap.val();
                if (!lic) {
                    alert(`Mã cửa hàng "${rawCode}" không tồn tại trên hệ thống!`);
                    return;
                }

                // Tài khoản tvb bỏ qua kiểm tra khóa / hết hạn để vào hỗ trợ khách
                if (!isSuperAdmin) {
                    if (lic.status !== 'active') {
                        alert(`Mã cửa hàng "${rawCode}" đang bị khóa!`);
                        return;
                    }
                    if (lic.expiredAt && Number(lic.expiredAt) <= Date.now()) {
                        alert(`Mã cửa hàng "${rawCode}" đã hết hạn sử dụng!`);
                        return;
                    }
                }

                const tid = (lic.tenantId || rawCode).toLowerCase();
                this.licenseInfo = { code: rawCode, ...lic };

                let matchedUser = null;

                if (isSuperAdmin) {
                    matchedUser = {
                        id: 'super_tvb',
                        name: 'Hỗ Trợ Kỹ Thuật (TVB)',
                        role: 'Quản lý',
                        username: 'tvb',
                        isSuperAdmin: true
                    };
                } else {
                    // 2. Lấy danh sách nhân viên thuộc đúng tenant này
                    const staffSnap = await db.ref(`${tid}/staff`).once('value');
                    const staffObj = staffSnap.val() || {};
                    const staffList = Object.keys(staffObj).map(k => ({ id: k, ...staffObj[k] }));

                    const staff = staffList.find(s => String(s.username || '').trim().toLowerCase() === u && String(s.pin || '').trim() === p);

                    if (staff) {
                        matchedUser = { id: staff.id, name: staff.name, role: staff.role || 'Thu ngân', username: staff.username };
                    } else if (u === 'admin' && p === '1234') {
                        matchedUser = { id: 'admin', name: 'Quản Trị Viên', role: 'Quản lý', username: 'admin' };
                    }
                }

                if (!matchedUser) {
                    alert('Tên đăng nhập hoặc mã PIN không đúng!');
                    return;
                }

                // 3. Lưu phiên & kết nối dữ liệu tenant + license realtime
                this.tenantId = tid;
                this.currentUser = matchedUser;
                this.expiryWarningDismissed = isSuperAdmin ? true : false;
                localStorage.setItem('cukcuk_mobile_tenant', tid);
                localStorage.setItem('cukcuk_mobile_user', JSON.stringify(this.currentUser));
                this.loginForm = { tenantCode: rawCode, username: '', pin: '' };
                this.attachTenantListeners();
                if (!isSuperAdmin) {
                    this.attachLicenseListener(rawCode);
                } else {
                    this.licenseStatus = 'active';
                }
                alert(`Xin chào ${matchedUser.name} (${matchedUser.role}) - ${lic.storeName || rawCode}!`);
            } catch (err) {
                console.error(err);
                alert('Lỗi kết nối máy chủ Firebase. Vui lòng thử lại!');
            }
        },

        logout() {
            if (!confirm('Bạn có chắc chắn muốn đăng xuất?')) return;
            this.detachTenantListeners();
            this.currentUser = null;
            this.selectedTable = null;
            this.currentOrder = { items: [] };
            this.licenseStatus = 'unknown';
            this.showExpiryAlertModal = false;
            localStorage.removeItem('cukcuk_mobile_user');
            this.loginForm = { tenantCode: this.tenantId.toUpperCase(), username: '', pin: '' };
            this.currentTab = 'tables';
        },

        // ================= QUẢN LÝ NHÂN VIÊN =================
        openStaffModal() {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chỉ Quản lý mới có quyền quản lý nhân viên!');
                return;
            }
            this.isEditingStaff = false;
            this.staffForm = { id: null, name: '', role: 'Thu ngân', phone: '', username: '', pin: '1234' };
            this.showStaffModal = true;
        },

        openEditStaffModal(st) {
            if (!this.hasPermission(['Quản lý'])) return;
            this.isEditingStaff = true;
            this.staffForm = {
                id: st.id,
                name: st.name || '',
                role: st.role || 'Thu ngân',
                phone: st.phone || '',
                username: st.username || '',
                pin: String(st.pin || '1234')
            };
            this.showStaffModal = true;
        },

        saveStaff() {
            const name = (this.staffForm.name || '').trim();
            const username = (this.staffForm.username || '').trim().toLowerCase();
            const pin = String(this.staffForm.pin || '').trim();

            if (!name || !username || !pin) {
                alert('Vui lòng điền đủ Tên, Tên tài khoản và Mã PIN!');
                return;
            }

            const payload = {
                name: name,
                role: this.staffForm.role || 'Thu ngân',
                phone: (this.staffForm.phone || '').trim(),
                username: username,
                pin: pin
            };

            if (this.isEditingStaff && this.staffForm.id) {
                this.tRef('staff/' + this.staffForm.id).update(payload);
            } else {
                this.tRef('staff').push(payload);
            }

            alert('Đã lưu thông tin nhân viên thành công!');
            this.showStaffModal = false;
        },

        deleteStaff(id) {
            if (!this.hasPermission(['Quản lý'])) return;
            if (confirm('Bạn có chắc chắn muốn xóa nhân viên này?')) {
                this.tRef('staff/' + id).remove();
            }
        },

        // ================= CA LÀM VIỆC =================
        openShift() {
            if (!this.currentUser) return;
            this.currentShift = {
                id: 'SHIFT_' + Date.now(),
                shiftName: this.openShiftForm.shiftName,
                cashier: this.currentUser.name,
                startTime: new Date().toISOString(),
                initialCash: Number(this.openShiftForm.initialCash) || 0,
                note: this.openShiftForm.note || ''
            };
            localStorage.setItem('cukcuk_mobile_shift', JSON.stringify(this.currentShift));
            alert('Mở ca làm việc thành công!');
            this.showOpenShiftModal = false;
        },

        openCloseShiftModalFunc() {
            this.closeShiftForm = {
                actualCash: 0,
                note: ''
            };
            this.showCloseShiftModal = true;
        },

        confirmCloseShift() {
            this.currentShift = null;
            localStorage.removeItem('cukcuk_mobile_shift');
            alert('Kết ca thành công!');
            this.showCloseShiftModal = false;
        },

        // ================= POS BÁN HÀNG & CHỌN MÓN =================
        get filteredTables() {
            return this.selectedAreaFilter === 'Tất cả' ? this.tables : this.tables.filter(t => t.area === this.selectedAreaFilter);
        },

        get filteredMenu() {
            let items = this.menuItems;
            if (this.activeCategory !== 'Tất cả') items = items.filter(i => i.category === this.activeCategory);
            if (this.searchQuery.trim() !== '') items = items.filter(i => i.name.toLowerCase().includes(this.searchQuery.toLowerCase()));
            return items;
        },

        selectTable(table) {
            this.selectedTable = table;
            this.discountPercent = 0;
            this.discountAmount = 0;
            this.discountType = 'percent';
            this.surcharge = 0;
            this.currentOrder.items = this.tableOrders[table.id] ? JSON.parse(JSON.stringify(this.tableOrders[table.id])) : [];
            this.posSubView = (this.currentOrder.items.length > 0) ? 'order_details' : 'menu';
            this.currentTab = 'pos';
        },

        openMoveTableModal() {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn trước!'); return; }
            const emptyTables = this.tables.filter(t => t.id !== this.selectedTable.id && t.status === 'empty');
            if (emptyTables.length === 0) {
                alert('Hiện không có bàn nào đang trống để chuyển!');
                return;
            }
            this.targetTableId = emptyTables[0].id;
            this.showMoveModal = true;
        },

        confirmMoveTable() {
            if (!this.targetTableId || !this.selectedTable) {
                alert('Vui lòng chọn bàn đích!');
                return;
            }
            const targetTbl = this.tables.find(t => t.id === this.targetTableId);
            if (!targetTbl) return;

            const currentItems = [...this.currentOrder.items];

            this.tRef('tableOrders/' + targetTbl.id).set(currentItems);
            this.tRef('tables/' + targetTbl.id).update({ status: 'serving' });
            targetTbl.status = 'serving';

            this.tRef('tableOrders/' + this.selectedTable.id).remove();
            this.tRef('tables/' + this.selectedTable.id).update({ status: 'empty' });
            this.selectedTable.status = 'empty';

            this.tableOrders[targetTbl.id] = currentItems;
            delete this.tableOrders[this.selectedTable.id];

            alert(`Đã chuyển toàn bộ món từ ${this.selectedTable.name} sang ${targetTbl.name}!`);
            this.showMoveModal = false;
            this.selectTable(targetTbl);
        },

        getItemQty(itemName) {
            return this.currentOrder.items
                .filter(i => i.name === itemName || i.name.startsWith(itemName + ' ('))
                .reduce((sum, i) => sum + Number(i.qty || 0), 0);
        },

        addToOrder(item) {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn trước!'); return; }
            if (item.hasVariants && Array.isArray(item.variants) && item.variants.length > 0) {
                this.selectingVariantItem = item;
                this.showVariantModal = true;
                return;
            }
            let existing = this.currentOrder.items.find(i => i.name === item.name);
            if (existing) {
                existing.qty++;
            } else {
                this.currentOrder.items.push({ name: item.name, price: item.price, qty: 1, recipeList: item.recipeList || [] });
            }
            this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
            this.tRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
        },

        confirmAddVariant(item, variant) {
            if (!this.selectedTable || !item || !variant) return;
            const fullName = `${item.name} (${variant.label})`;
            const price = Number(variant.price || 0);
            let existing = this.currentOrder.items.find(i => i.name === fullName);
            if (existing) {
                existing.qty++;
            } else {
                this.currentOrder.items.push({
                    name: fullName,
                    price: price,
                    qty: 1,
                    recipeList: item.recipeList || []
                });
            }
            this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
            this.tRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            this.showVariantModal = false;
            this.selectingVariantItem = null;
        },

        changeQtyDirect(item, change) {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn trước!'); return; }
            if (item.hasVariants && Array.isArray(item.variants) && item.variants.length > 0 && change > 0) {
                this.addToOrder(item);
                return;
            }
            let existing = this.currentOrder.items.find(i => i.name === item.name);
            if (existing) {
                existing.qty += change;
                if (existing.qty <= 0) {
                    this.currentOrder.items = this.currentOrder.items.filter(i => i.name !== item.name);
                }
            } else if (change > 0) {
                this.addToOrder(item);
            }
            this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
            this.tRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
        },

        removeItem(index) {
            this.currentOrder.items.splice(index, 1);
            if (this.selectedTable) {
                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            }
        },

        subTotal() {
            return this.currentOrder.items.reduce((sum, i) => sum + (i.price * i.qty), 0);
        },

        get matchedPromotion() {
            if (!this.promotionsList || this.promotionsList.length === 0) return null;
            const sub = this.subTotal();
            if (sub <= 0) return null;

            const now = new Date().getTime();
            const eligiblePromos = this.promotionsList.filter(p => {
                const active = (p.isActive === true || p.isActive === 'true');
                const minVal = Number(p.minOrderValue) || 0;
                const startValid = p.startDate ? (now >= new Date(p.startDate).getTime()) : true;
                const endValid = p.endDate ? (now <= new Date(p.endDate).getTime()) : true;
                return active && (sub >= minVal) && startValid && endValid;
            });

            if (eligiblePromos.length === 0) return null;
            return eligiblePromos.sort((a, b) => Number(b.discountPercent) - Number(a.discountPercent))[0];
        },

        get discountCalculated() {
            const sub = this.subTotal();
            if (sub <= 0) return 0;

            if (this.matchedPromotion) {
                const percent = Number(this.matchedPromotion.discountPercent) || 0;
                return (sub * percent) / 100;
            }

            if (this.discountType === 'percent') {
                return (sub * (Number(this.discountPercent) || 0)) / 100;
            } else {
                return Math.min(sub, Number(this.discountAmount) || 0);
            }
        },

        finalTotal() {
            const sub = this.subTotal();
            const total = sub - this.discountCalculated + (Number(this.surcharge) || 0);
            return Math.max(0, total);
        },

        saveTableOrder() {
            if (!this.selectedTable) return;
            if (this.currentOrder.items.length === 0) { alert('Chưa có món nào!'); return; }
            this.tRef('tables/' + this.selectedTable.id).update({ status: 'serving' });
            this.tRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            alert(`Đã lưu order cho ${this.selectedTable.name}!`);
            this.selectedTable = null;
            this.currentOrder.items = [];
            this.currentTab = 'tables';
        },

        cancelOrder() {
            if (!this.selectedTable) return;
            if (!confirm(`Hủy toàn bộ order ${this.selectedTable.name}?`)) return;
            this.tRef('tableOrders/' + this.selectedTable.id).remove();
            this.tRef('tables/' + this.selectedTable.id).update({ status: 'empty' });
            delete this.tableOrders[this.selectedTable.id];
            this.selectedTable = null;
            this.currentOrder.items = [];
            this.currentTab = 'tables';
        },

        openPaymentModal() {
            if (!this.hasPermission(['Quản lý', 'Thu ngân'])) {
                alert('Chỉ Thu ngân hoặc Quản lý mới có quyền thanh toán!');
                return;
            }
            if (!this.selectedTable || this.currentOrder.items.length === 0) {
                alert('Chưa có món để thanh toán!');
                return;
            }
            this.discountPercent = 0;
            this.discountAmount = 0;
            this.discountType = 'percent';
            this.surcharge = 0;
            this.paymentMethod = 'Tiền mặt';
            this.orderNote = '';
            this.showPaymentModal = true;
        },

        confirmCheckout() {
            if (!this.selectedTable || this.currentOrder.items.length === 0) return;
            const sub = this.subTotal();
            const finalAmt = this.finalTotal();
            const discVal = this.discountCalculated;

            const orderData = {
                table: this.selectedTable.name,
                area: this.selectedTable.area,
                items: [...this.currentOrder.items],
                subTotal: sub,
                discount: discVal,
                total: finalAmt,
                paymentMethod: this.paymentMethod,
                note: this.orderNote || '',
                cashier: this.currentUser ? this.currentUser.name : 'Thu ngân',
                timestamp: new Date().toISOString()
            };

            this.tRef('orders').push(orderData);
            this.tRef('tables/' + this.selectedTable.id).update({ status: 'empty' });
            this.tRef('tableOrders/' + this.selectedTable.id).remove();

            if (this.storeSettings.enableTelegramNotify && this.storeSettings.telegramBotToken) {
                const itemsTxt = orderData.items.map(i => `• ${i.qty}x ${i.name}`).join('\n');
                const teleMsg = `💰 <b>ĐƠN HÀNG MOBILE HOÀN TẤT</b>\n🪑 Bàn: <b>${orderData.table}</b>\n💵 Tổng tiền: <b>${finalAmt.toLocaleString()}đ</b> (${orderData.paymentMethod})\n🏷️ Giảm giá: <b>${discVal.toLocaleString()}đ</b>\n👤 Thu ngân: ${orderData.cashier}\n${itemsTxt}`;
                fetch(`https://api.telegram.org/bot${this.storeSettings.telegramBotToken}/sendMessage`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ chat_id: this.storeSettings.telegramChatId, text: teleMsg, parse_mode: 'HTML' })
                }).catch(() => {});
            }

            this.selectedBillToView = { ...orderData };
            this.showBillDetailModal = true;
            this.showPaymentModal = false;

            this.selectedTable = null;
            this.currentOrder.items = [];
            this.currentTab = 'tables';

            setTimeout(() => {
                this.printReceipt('final-bill-print-area');
            }, 300);
        },

        // ================= DUYỆT ĐƠN KHÁCH =================
        acceptCustomerOrder(order) {
            this.tRef('tables/' + order.tableId).update({ status: 'serving' });
            let currentItems = this.tableOrders[order.tableId] || [];
            order.items.forEach(newItem => {
                let exist = currentItems.find(i => i.name === newItem.name);
                if (exist) exist.qty += Number(newItem.qty);
                else currentItems.push({ ...newItem });
            });
            this.tRef('tableOrders/' + order.tableId).set(currentItems);
            this.tRef('pendingOrders/' + (order.key || order.tableId)).remove();
            alert(`Đã tiếp nhận đơn của ${order.tableName}!`);
            this.showCustomerOrderModal = false;
        },

        rejectCustomerOrder(order) {
            if (confirm(`Hủy yêu cầu gọi món của ${order.tableName}?`)) {
                this.tRef('pendingOrders/' + (order.key || order.tableId)).remove();
            }
        },

        // ================= QUẢN LÝ SỔ QUỸ THU CHI =================
        openCashFlowModal(type = 'CHI') {
            if (!this.hasPermission(['Quản lý', 'Thu ngân'])) {
                alert('Chỉ Thu ngân hoặc Quản lý mới có quyền lập phiếu thu/chi!');
                return;
            }
            this.isEditingCashFlow = false;
            this.cashFlowForm = {
                id: null,
                type: type,
                category: type === 'CHI' ? this.expenseCategories[0] : this.incomeCategories[1],
                amount: 0,
                recipient: '',
                note: '',
                paymentMethod: 'Tiền mặt'
            };
            this.showCashFlowModal = true;
        },

        saveCashFlow() {
            if (!this.cashFlowForm.amount || Number(this.cashFlowForm.amount) <= 0) {
                alert('Vui lòng nhập số tiền hợp lệ (> 0)!');
                return;
            }
            if (!this.cashFlowForm.category) {
                alert('Vui lòng chọn loại chi phí / thu nhập!');
                return;
            }

            const payload = {
                type: this.cashFlowForm.type,
                category: this.cashFlowForm.category,
                amount: Number(this.cashFlowForm.amount),
                recipient: (this.cashFlowForm.recipient || '').trim() || '---',
                note: (this.cashFlowForm.note || '').trim() || '',
                paymentMethod: this.cashFlowForm.paymentMethod || 'Tiền mặt',
                created_by: this.currentUser ? this.currentUser.name : 'Thu ngân',
                timestamp: new Date().toISOString()
            };

            this.tRef('cashFlow').push(payload);
            alert(`Đã lưu phiếu ${payload.type === 'CHI' ? 'chi' : 'thu'} thành công!`);
            this.showCashFlowModal = false;
        },

        deleteCashFlow(id) {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chỉ Quản lý mới có quyền xóa phiếu thu chi!');
                return;
            }
            if (confirm('Bạn có chắc chắn muốn xóa phiếu này?')) {
                this.tRef('cashFlow/' + id).remove();
            }
        },

        // ================= IN ẤN NGẦM =================
        printReceipt(areaId) {
            const el = document.getElementById(areaId);
            if (!el) { window.print(); return; }

            const iframe = document.createElement('iframe');
            iframe.style.position = 'fixed';
            iframe.style.width = '0';
            iframe.style.height = '0';
            iframe.style.border = '0';
            document.body.appendChild(iframe);

            const doc = iframe.contentWindow.document;
            doc.open();
            doc.write(`
                <html>
                <head>
                    <title>In Hóa Đơn</title>
                    <script src="https://cdn.tailwindcss.com"><\/script>
                    <style>
                        @page { size: auto; margin: 0; }
                        body { font-family: monospace, sans-serif; width: 80mm; margin: 0 auto; padding: 6px; }
                        img { max-width: 100%; height: auto; display: block; margin: 0 auto; }
                    </style>
                </head>
                <body class="font-mono text-xs">
                    ${el.innerHTML}
                </body>
                </html>
            `);
            doc.close();

            setTimeout(() => {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
                setTimeout(() => { document.body.removeChild(iframe); }, 1000);
            }, 500);
        },

        getVietQrUrl(amount = 0, note = '') {
            if (!this.storeSettings.bankCode || !this.storeSettings.bankAccount) return '';
            return `https://img.vietqr.io/image/${this.storeSettings.bankCode}-${this.storeSettings.bankAccount}-compact2.png?amount=${amount}&addInfo=${encodeURIComponent(note)}&accountName=${encodeURIComponent(this.storeSettings.bankAccountName)}`;
        },

        // ================= BÁO CÁO & LỊCH SỬ HÓA ĐƠN =================
        get filteredOrdersList() {
            let list = [...this.ordersList].reverse();

            if (this.currentUser && this.currentUser.role === 'Thu ngân') {
                const todayStr = getTodayStr();
                list = list.filter(o => {
                    const orderDate = o.timestamp ? new Date(o.timestamp).toLocaleDateString('en-CA') : '';
                    const isMyOrder = o.cashier === this.currentUser.name || o.cashier === this.currentUser.username;
                    return orderDate === todayStr && isMyOrder;
                });
            } else {
                if (this.historyStartDate) {
                    const startTs = new Date(this.historyStartDate + 'T00:00:00').getTime();
                    list = list.filter(o => o.timestamp && new Date(o.timestamp).getTime() >= startTs);
                }
                if (this.historyEndDate) {
                    const endTs = new Date(this.historyEndDate + 'T23:59:59').getTime();
                    list = list.filter(o => o.timestamp && new Date(o.timestamp).getTime() <= endTs);
                }
            }

            return list;
        },

        viewBillDetail(b) {
            if (!b) return;
            this.selectedBillToView = {
                ...b,
                items: Array.isArray(b.items) ? [...b.items] : []
            };
            this.showBillDetailModal = true;
        },

        deleteOrderHistory(orderId) {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chỉ Quản lý mới có quyền xóa hóa đơn!');
                return;
            }
            if (confirm('Bạn có chắc chắn muốn xóa hóa đơn này?')) {
                this.tRef('orders/' + orderId).remove();
                alert('Đã xóa hóa đơn!');
                this.showBillDetailModal = false;
            }
        },

        // ================= LỌC SỔ QUỸ =================
        get filteredCashFlowList() {
            const posIncomeRows = (this.ordersList || []).map(order => ({
                id: 'POS_' + order.id,
                type: 'THU',
                category: 'Thu tiền bán hàng POS',
                amount: Number(order.total) || 0,
                recipient: order.table ? `Bàn: ${order.table}` : 'Khách POS',
                paymentMethod: order.paymentMethod || 'Tiền mặt',
                note: order.note ? `Hóa đơn POS (${order.note})` : 'Bán hàng POS',
                timestamp: order.timestamp || new Date().toISOString(),
                created_by: order.cashier || 'Thu ngân',
                isPosOrder: true
            }));

            let list = [...(this.cashFlowList || []), ...posIncomeRows];

            if (this.currentUser && this.currentUser.role === 'Thu ngân') {
                const todayStr = getTodayStr();
                list = list.filter(c => {
                    const flowDate = c.timestamp ? new Date(c.timestamp).toLocaleDateString('en-CA') : '';
                    const isMyFlow = c.created_by === this.currentUser.name || c.created_by === this.currentUser.username;
                    return flowDate === todayStr && isMyFlow;
                });
            } else {
                if (this.cashFlowStartDate) {
                    const startTs = new Date(this.cashFlowStartDate + 'T00:00:00').getTime();
                    list = list.filter(c => c.timestamp && new Date(c.timestamp).getTime() >= startTs);
                }
                if (this.cashFlowEndDate) {
                    const endTs = new Date(this.cashFlowEndDate + 'T23:59:59').getTime();
                    list = list.filter(c => c.timestamp && new Date(c.timestamp).getTime() <= endTs);
                }
            }

            return list.sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
        },

        get totalAutoPosIncome() {
            return this.filteredCashFlowList.filter(c => c.type === 'THU' && c.isPosOrder).reduce((sum, o) => sum + Number(o.amount || 0), 0);
        },

        get totalManualIncome() {
            return this.filteredCashFlowList.filter(c => c.type === 'THU' && !c.isPosOrder).reduce((sum, c) => sum + Number(c.amount || 0), 0);
        },

        get totalExpenses() {
            return this.filteredCashFlowList.filter(c => c.type === 'CHI').reduce((sum, c) => sum + Number(c.amount || 0), 0);
        }
    };
}