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
    return {
        // ================= MULTI-TENANT & LICENSE =================
        tenantId: (localStorage.getItem('htpos_tenant_id') || '').trim().toLowerCase(),
        _activeRefs: [],
        licenseInfo: null,
        licenseStatus: 'unknown', // 'active' | 'expiring' | 'expired' | 'locked'
        licenseDaysLeft: null,
        showExpiryAlertModal: false,
        expiryWarningDismissed: false,

        getTenantId() {
            return (this.tenantId || localStorage.getItem('htpos_tenant_id') || '').trim().toLowerCase();
        },

        tenantRef(path) {
            const tid = this.getTenantId();
            if (!tid) throw new Error('Chưa xác định mã cửa hàng (tenantId)');
            return db.ref(`${tid}/${path}`);
        },

        stopListeners() {
            this._activeRefs.forEach(r => {
                try { r.off(); } catch (e) {}
            });
            this._activeRefs = [];
            try {
                const code = (this.licenseInfo?.code || this.getTenantId() || '').toUpperCase();
                if (code) db.ref('licenses/' + code).off();
            } catch (e) {}
        },

        listen(path, cb) {
            const r = this.tenantRef(path);
            r.on('value', cb);
            this._activeRefs.push(r);
            return r;
        },

        attachLicenseListener(rawCode) {
            const code = (rawCode || this.getTenantId() || '').toUpperCase();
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

        get licenseExpiryDateText() {
            if (!this.licenseInfo || !this.licenseInfo.expiredAt) return '-';
            return new Date(Number(this.licenseInfo.expiredAt)).toLocaleDateString('vi-VN');
        },

        dismissExpiryWarning() {
            this.showExpiryAlertModal = false;
            this.expiryWarningDismissed = true;
        },

        requestLicenseRenewal() {
            const code = (this.licenseInfo?.code || this.getTenantId() || '').toUpperCase();
            const store = this.licenseInfo?.storeName || this.storeSettings.storeName || '';
            const msg = `Chào Admin, tôi cần gia hạn bản quyền HTSOFT POS:\n• Mã quán: ${code}\n• Tên quán: ${store}\n• Hạn hiện tại: ${this.licenseExpiryDateText}`;
            if (navigator.clipboard) {
                navigator.clipboard.writeText(msg).catch(() => {});
            }
            alert('Đã sao chép thông tin yêu cầu gia hạn!\nBạn có thể dán và gửi qua Zalo/Hotline hỗ trợ để được kích hoạt nhanh.');
        },

        // ================= NAVIGATION & CHUNG =================
        currentTab: 'tables',
        searchQuery: '',
        selectedAreaFilter: 'Tất cả',
        activeCategory: 'Tất cả',
        categories: ['Tất cả', 'Café', 'Trà', 'Nước ngọt', 'Đồ ăn'],
        showCategoryModal: false,
        isEditingCategory: false,
        categoryOldName: '',
        categoryInputName: '',
        reportsSubTab: 'overview', // 'overview' | 'items' | 'staff' | 'tables' | 'others'
        reportStartDate: '',
        reportEndDate: '',

        // Lọc danh sách hóa đơn theo khoảng ngày báo cáo
        get reportFilteredOrders() {
            let list = [...this.ordersList];
            if (this.reportStartDate) {
                const start = new Date(this.reportStartDate + 'T00:00:00').getTime();
                list = list.filter(o => o.timestamp && new Date(o.timestamp).getTime() >= start);
            }
            if (this.reportEndDate) {
                const end = new Date(this.reportEndDate + 'T23:59:59').getTime();
                list = list.filter(o => o.timestamp && new Date(o.timestamp).getTime() <= end);
            }
            return list;
        },

        // 1. Báo cáo theo mặt hàng (Số lượng & Doanh thu món)
        get reportByItems() {
            const itemMap = {};
            this.reportFilteredOrders.forEach(order => {
                (order.items || []).forEach(it => {
                    if (!itemMap[it.name]) {
                        itemMap[it.name] = { name: it.name, category: it.category || 'Món khác', qty: 0, revenue: 0 };
                    }
                    itemMap[it.name].qty += Number(it.qty || 0);
                    itemMap[it.name].revenue += (Number(it.price || 0) * Number(it.qty || 0));
                });
            });
            return Object.values(itemMap).sort((a, b) => b.revenue - a.revenue);
        },

        // Tự động lấy danh sách sản phẩm từ Thực đơn (Menu) để đưa vào Kho Sản Phẩm
        get inventorySP() {
            return (this.menuItems || []).map(m => ({
                id: m.id,
                name: m.name,
                unit: m.unit || 'ly',
                stock: m.stock !== undefined ? Number(m.stock) : 0,
                image: m.image || ''
            }));
        },

        // 2. Báo cáo doanh thu theo nhân viên
        get reportByStaff() {
            const staffMap = {};
            this.reportFilteredOrders.forEach(order => {
                const cashier = order.cashier || 'Chưa xác định';
                if (!staffMap[cashier]) {
                    staffMap[cashier] = { name: cashier, orderCount: 0, totalRevenue: 0, cashRevenue: 0, bankRevenue: 0 };
                }
                staffMap[cashier].orderCount++;
                staffMap[cashier].totalRevenue += Number(order.total || 0);
                if (order.paymentMethod === 'Tiền mặt') {
                    staffMap[cashier].cashRevenue += Number(order.total || 0);
                } else {
                    staffMap[cashier].bankRevenue += Number(order.total || 0);
                }
            });
            return Object.values(staffMap).sort((a, b) => b.totalRevenue - a.totalRevenue);
        },

        // 3. Báo cáo theo bàn / vị trí
        get reportByTables() {
            const tableMap = {};
            this.reportFilteredOrders.forEach(order => {
                const tblKey = order.table || 'Khách lẻ / Mang về';
                if (!tableMap[tblKey]) {
                    tableMap[tblKey] = { name: tblKey, area: order.area || 'Chung', orderCount: 0, revenue: 0 };
                }
                tableMap[tblKey].orderCount++;
                tableMap[tblKey].revenue += Number(order.total || 0);
            });
            return Object.values(tableMap).sort((a, b) => b.revenue - a.revenue);
        },

        // 4. Báo cáo phương thức thanh toán
        get reportByPaymentMethods() {
            const payMap = {
                'Tiền mặt': { name: 'Tiền mặt', count: 0, amount: 0 },
                'Chuyển khoản': { name: 'Chuyển khoản', count: 0, amount: 0 },
                'Mã QR': { name: 'Mã QR', count: 0, amount: 0 },
                'Thẻ': { name: 'Thẻ (POS)', count: 0, amount: 0 }
            };
            this.reportFilteredOrders.forEach(o => {
                const method = o.paymentMethod || 'Tiền mặt';
                if (!payMap[method]) payMap[method] = { name: method, count: 0, amount: 0 };
                payMap[method].count++;
                payMap[method].amount += Number(o.total || 0);
            });
            return Object.values(payMap);
        },

        // 5. Báo cáo khung giờ bán hàng (Giờ vàng)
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

        // Quản lý QR Code & Đơn khách tự đặt
        pendingCustomerOrders: [],
        showCustomerOrderModal: false,
        selectedPendingOrder: null,
        showQrModal: false,
        selectedTableForQr: null,
        showAllQrModal: false,
        importSearchQuery: '',
        showImportDropdown: false,

        // Quản lý in kết ca
        selectedShiftToPrint: null,
        showPrintShiftModal: false,

        tabs: [
            { id: 'pos', name: 'Bán hàng POS', icon: 'fa-solid fa-cash-register' },
            { id: 'tables', name: 'Quản lý Bàn', icon: 'fa-solid fa-chair' },
            { id: 'menu', name: 'Quản lý Món', icon: 'fa-solid fa-utensils' },
            { id: 'inventory', name: 'Quản lý Kho', icon: 'fa-solid fa-warehouse' },
            { id: 'history_orders', name: 'Lịch sử HĐ', icon: 'fa-solid fa-clock-rotate-left' },
            { id: 'cashflow', name: 'Sổ Quỹ Thu Chi', icon: 'fa-solid fa-wallet' },
            { id: 'staff', name: 'Nhân viên', icon: 'fa-solid fa-users' },
            { id: 'reports', name: 'Báo cáo', icon: 'fa-solid fa-chart-pie' },
            { id: 'settings', name: 'Cài đặt', icon: 'fa-solid fa-gear' }
        ],
        areas: ['Tầng trệt', 'Sân thượng', 'Phòng máy lạnh'],
        tables: [],
        menuItems: [],

        // Quản lý Cài đặt & Khuyến mãi
        settingsSubTab: 'store', // 'store' | 'promotions' | 'logs'
        systemLogsList: [],
        storeSettings: {
            storeName: 'HTSOFT POS',
            address: '41/2 Đinh Tiên Hoàng, Đà Lạt',
            phone: '0972.023.222',
            wifiPass: 'homescoffee888',
            footerMessage: 'Xin cảm ơn quý khách & Hẹn gặp lại!',
            paperSize: '80mm',
            showQrPayment: true,
            showGiftQr: true,
            bankCode: 'MB',
            bankAccount: '0972023222',
            bankAccountName: 'HTSOFT POS',
            telegramBotToken: '',
            telegramChatId: '',
            enableTelegramNotify: true
        },
        promotionsList: [],
        showPromoModal: false,
        isEditingPromo: false,
        promoForm: {
            id: null,
            name: '',
            minOrderValue: 100000,
            discountPercent: 10,
            startDate: '',
            endDate: '',
            isActive: true
        },

        // ================= TÀI KHOẢN & CA LÀM VIỆC =================
        currentUser: JSON.parse(localStorage.getItem('cukcuk_user') || 'null'),
        loginForm: {
            tenantCode: (localStorage.getItem('htpos_tenant_id') || '').toUpperCase(),
            username: '',
            pin: ''
        },
        currentShift: JSON.parse(localStorage.getItem('cukcuk_shift') || 'null'),
        showOpenShiftModal: false,
        showCloseShiftModal: false,
        openShiftForm: { initialCash: 500000, shiftName: 'Ca Sáng (06:00 - 14:00)', note: '' },
        closeShiftForm: { actualCash: 0, note: '' },
        shiftsHistory: [],
        staffList: [],
        showStaffModal: false,
        isEditingStaff: false,
        staffForm: { id: null, name: '', role: 'Thu ngân', phone: '', username: '', pin: '1234' },

        // ================= BÁN HÀNG & ORDER =================
        ordersList: [],
        selectedTable: null,
        tableOrders: {},
        showCustomPriceModal: false,
        editingPriceIndex: null,
        customPriceInput: 0,
        currentOrder: { items: [] },
        discountPercent: 0,
        discountAmount: 0,
        discountType: 'percent',
        surcharge: 0,
        paymentMethod: 'Tiền mặt',
        orderNote: '',
        showItemNoteModal: false,
        editingItemNoteIndex: null,
        itemNoteText: '',
        quickNoteTags: ['Ít đá', 'Không đá', 'Nhiều đá', 'Ít ngọt', 'Không đường', 'Nhiều sữa', 'Mang về', 'Nóng'],
        customerGivenMoney: 0,
        showPaymentModal: false,
        showBillModal: false,

        // Modal Đổi / Gộp / Tách bàn
        showMoveModal: false, targetTableId: '',
        showMergeModal: false, sourceTableIdForMerge: '',
        showSplitModal: false, targetTableIdForSplit: '', splitItemIndices: [],

        // Modal Bàn / Khu vực / Món
        showTableModal: false, isEditingTable: false, tableForm: { id: null, name: '', area: 'Tầng trệt', status: 'empty' },
        showAreaModal: false, newAreaName: '',
        showMenuModal: false, isEditingMenu: false,
        menuForm: {
            id: null,
            name: '',
            image: '',
            category: 'Café',
            price: 25000,
            unit: 'ly',
            hasVariants: false,
            variants: [{ label: '', price: 60000 }],
            recipeList: []
        },

        // Modal chọn mức giá khi bán hàng POS
        showVariantModal: false,
        selectingVariantItem: null,

        // ================= KHO & NHÀ CUNG CẤP =================
        invSubTab: 'xnt',
        inventoryNVL: [],
        unitsList: ['g', 'kg', 'ml', 'lít', 'chai', 'lon', 'gói', 'hộp', 'thùng', 'cái'],
        showUnitModal: false,
        newUnitName: '',
        importTab: 'nvl',
        importOrder: { supplier: '', paymentMethod: 'Tiền mặt', note: '', items: [] },
        selectedImportItemId: '',
        showInventoryModal: false,
        invForm: { id: null, name: '', stock: 100, unit: 'g', type: 'nvl' },
        suppliersList: [],
        showSupplierModal: false,
        isEditingSupplier: false,
        supplierForm: { id: null, name: '', phone: '', address: '', note: '' },
        inventoryHistory: [],

        // ================= SỬA XUẤT-NHẬP-TỒN =================
        showEditStockModal: false,
        editStockForm: { id: '', name: '', stock: 0, isNVL: true },
        // ================= TRẢ CÔNG NỢ NCC =================
        showPayDebtModal: false,
        payDebtForm: {
            supplierId: '',
            supplierName: '',
            maxDebt: 0,
            amount: 0,
            paymentMethod: 'Tiền mặt',
            note: ''
        },
        // ================= LỊCH SỬ HÓA ĐƠN =================
        historyFilterKeyword: '',
        historyFilterDate: '',
        historyFilterPayment: 'Tất cả',
        selectedBillToView: null,
        showBillDetailModal: false,
        showEditBillModal: false,
        editingBillForm: { id: null, table: '', paymentMethod: 'Tiền mặt', total: 0, note: '', discount: 0, subTotal: 0 },

        // ================= CÀI ĐẶT MINI GAME & QUÀ TẶNG =================
        miniGamePrizes: [],
        showPrizeModal: false,
        isEditingPrize: false,
        prizeForm: { id: null, name: '', type: 'discount', value: 10, chance: 20, isActive: true },
        giftVoucherCode: '',
        appliedVoucherInfo: null,

        // ================= VOUCHER ĐÁNH GIÁ GOOGLE MAPS =================
        mapsVouchersList: [],
        mapsVoucherTab: 'pending', // 'pending' | 'approved'
        showMapsVoucherModal: false,
        mapsApproveForm: {
            discountType: 'percent',
            discountValue: 10
        },

        xntSearchKeyword: '',
        importViewMode: 'list', // 'list' hoặc 'form'
        editingImportId: null,

        // ================= SỔ QUỸ THU CHI =================
        cashFlowList: [],
        showCashFlowModal: false,
        isEditingCashFlow: false,
        cashFlowFilterType: 'Tất cả',
        cashFlowFilterCategory: 'Tất cả',
        cashFlowFilterDate: '',
        cashFlowForm: { id: null, type: 'CHI', category: 'Tiền điện/nước/mạng', amount: 0, recipient: '', note: '', paymentMethod: 'Tiền mặt' },
        expenseCategories: [
            'Tiền điện/nước/mạng', 'Mặt bằng', 'Mua nguyên vật liệu ngoài',
            'Lương/Thưởng nhân viên', 'Sửa chữa/Bảo trì thiết bị',
            'Văn phòng phẩm/Vật dụng quán', 'Chi phí marketing/Quảng cáo', 'Chi phí khác'
        ],
        incomeCategories: [
            'Thu tiền bán hàng POS (Tự động)', 'Thu hoàn tiền / Chiết khấu NCC',
            'Thu thanh lý đồ dùng/phế liệu', 'Chủ quán nộp tiền vào quỹ', 'Thu nhập khác'
        ],

        // ================= KHỞI TẠO DỮ LIỆU REALTIME =================
        init() {
            if (this.getTenantId() && this.currentUser) {
                this.startListeners();
                this.attachLicenseListener(this.getTenantId());
            }
        },

        startListeners() {
            this.stopListeners();
            if (!this.getTenantId()) return;

            this.listen('menu', snap => {
                const d = snap.val();
                this.menuItems = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('tables', snap => {
                const d = snap.val();
                this.tables = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('areas', snap => {
                const d = snap.val();
                if (d) this.areas = d;
            });

            this.listen('systemLogs', snap => {
                const d = snap.val();
                this.systemLogsList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })).reverse() : [];
            });

            this.listen('categories', snap => {
                const d = snap.val();
                if (d && Array.isArray(d)) {
                    this.categories = ['Tất cả', ...d.filter(c => c !== 'Tất cả')];
                }
            });

            this.listen('miniGamePrizes', snap => {
                const d = snap.val();
                this.miniGamePrizes = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('vouchers', snap => {
                const d = snap.val();
                if (!d) {
                    this.mapsVouchersList = [];
                    return;
                }
                this.mapsVouchersList = Object.keys(d)
                    .map(k => {
                        const item = d[k] || {};
                        const dType = item.discountType || 'percent';
                        const dVal = Number(item.discountValue !== undefined ? item.discountValue : (item.discountPercent || 10));
                        const isUsed = item.status === 'used' || item.isUsed === true;
                        return {
                            id: k,
                            code: item.code || k,
                            ...item,
                            customerName: item.reviewerName || item.customerName || 'Khách đánh giá Maps',
                            proofImage: item.screenshot || item.proofImage || '',
                            discountType: dType,
                            discountValue: dVal,
                            isUsed: isUsed,
                            createdAt: item.createdAt || 0
                        };
                    })
                    .filter(item => !item.isUsed && (item.status === 'pending' || item.status === 'approved'))
                    .sort((a, b) => {
                        const tA = typeof a.createdAt === 'number' ? a.createdAt : new Date(a.createdAt || 0).getTime();
                        const tB = typeof b.createdAt === 'number' ? b.createdAt : new Date(b.createdAt || 0).getTime();
                        return tB - tA;
                    });
            });

            this.listen('pendingOrders', snap => {
                const d = snap.val();
                this.pendingCustomerOrders = d ? Object.keys(d).map(k => ({ tableId: k, ...d[k] })) : [];
            });

            this.listen('settings/store', snap => {
                const d = snap.val();
                if (d) this.storeSettings = { ...this.storeSettings, ...d };
            });

            this.listen('promotions', snap => {
                const d = snap.val();
                this.promotionsList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('suppliers', snap => {
                const d = snap.val();
                this.suppliersList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('inventoryHistory', snap => {
                const d = snap.val();
                this.inventoryHistory = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })).reverse() : [];
            });

            this.listen('cashFlow', snap => {
                const d = snap.val();
                this.cashFlowList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('shiftsHistory', snap => {
                const d = snap.val();
                this.shiftsHistory = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('units', snap => {
                const d = snap.val();
                if (d) this.unitsList = d;
            });

            this.listen('tableOrders', snap => {
                this.tableOrders = snap.val() || {};
                if (this.selectedTable) {
                    this.currentOrder.items = this.tableOrders[this.selectedTable.id] || [];
                }
            });

            this.listen('inventoryNVL', snap => {
                this.inventoryNVL = snap.val() ? Object.keys(snap.val()).map(k => ({ id: k, ...snap.val()[k] })) : [];
            });

            this.listen('staff', snap => {
                const d = snap.val();
                this.staffList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });

            this.listen('orders', snap => {
                const d = snap.val();
                this.ordersList = d ? Object.keys(d).map(k => ({ id: k, ...d[k] })) : [];
            });
        },

        // ================= PHÂN QUYỀN & CHUYỂN TAB =================
        hasPermission(allowedRoles = []) {
            if (!this.currentUser) return false;
            if (this.currentUser.role === 'Quản lý' || this.currentUser.username === 'admin') return true;
            return allowedRoles.includes(this.currentUser.role);
        },

        switchTab(tabId) {
            const managerOnlyTabs = ['reports', 'staff', 'inventory', 'settings'];
            if (managerOnlyTabs.includes(tabId) && !this.hasPermission(['Quản lý'])) {
                alert('Bạn không có quyền truy cập vào mục này! Chỉ Quản lý mới có quyền.');
                return;
            }

            const cashierTabs = ['history_orders', 'cashflow'];
            if (cashierTabs.includes(tabId) && !this.hasPermission(['Quản lý', 'Thu ngân'])) {
                alert('Chức năng này chỉ dành cho Thu ngân và Quản lý!');
                return;
            }

            this.currentTab = tabId;
        },

        // ================= XÁC THỰC ĐĂNG NHẬP / ĐĂNG XUẤT (MULTI-TENANT) =================
        async login() {
            const rawCode = (this.loginForm.tenantCode || '').trim().toUpperCase();
            const u = (this.loginForm.username || '').trim().toLowerCase();
            const p = String(this.loginForm.pin || '').trim();

            if (!rawCode) {
                alert('Vui lòng nhập Mã cửa hàng / Key!');
                return;
            }
            if (!u || !p) {
                alert('Vui lòng nhập đầy đủ Tên đăng nhập và Mã PIN!');
                return;
            }

            const isSuperAdmin = (u === 'tvb' && p === '777999');

            try {
                // 1. Kiểm tra license
                const licSnap = await db.ref('licenses/' + rawCode).once('value');
                const lic = licSnap.val();
                if (!lic) {
                    alert(`Mã cửa hàng "${rawCode}" không tồn tại trên hệ thống!`);
                    return;
                }

                // Tài khoản tvb bỏ qua kiểm tra khóa / hết hạn để vào hỗ trợ khách
                if (!isSuperAdmin) {
                    if (lic.status !== 'active') {
                        alert(`Mã cửa hàng "${rawCode}" hiện đang bị khóa!`);
                        return;
                    }
                    if (lic.expiredAt && Number(lic.expiredAt) <= Date.now()) {
                        alert(`Mã cửa hàng "${rawCode}" đã hết hạn sử dụng! Vui lòng gia hạn.`);
                        return;
                    }
                }

                // 2. Lưu tenantId (chữ thường)
                const tid = rawCode.toLowerCase();
                this.tenantId = tid;
                localStorage.setItem('htpos_tenant_id', tid);

                // 3. Kiểm tra tài khoản trong nhánh riêng của quán
                if (isSuperAdmin) {
                    this.currentUser = {
                        id: 'super_tvb',
                        name: 'Hỗ Trợ Kỹ Thuật (TVB)',
                        role: 'Quản lý',
                        username: 'tvb',
                        isSuperAdmin: true
                    };
                } else {
                    const staffSnap = await this.tenantRef('staff').once('value');
                    const staffData = staffSnap.val() || {};
                    const list = Object.keys(staffData).map(k => ({ id: k, ...staffData[k] }));
                    this.staffList = list;

                    const staff = list.find(s =>
                        String(s.username || '').trim().toLowerCase() === u &&
                        String(s.pin || '').trim() === p
                    );

                    if (staff) {
                        this.currentUser = {
                            id: staff.id,
                            name: staff.name,
                            role: staff.role || 'Thu ngân',
                            username: staff.username
                        };
                    } else if (u === 'admin' && p === '1234') {
                        this.currentUser = { id: 'admin', name: 'Quản Trị Viên', role: 'Quản lý', username: 'admin' };
                    } else {
                        alert('Tên đăng nhập hoặc mã PIN không chính xác!');
                        return;
                    }
                }

                this.expiryWarningDismissed = isSuperAdmin ? true : false;
                localStorage.setItem('cukcuk_user', JSON.stringify(this.currentUser));
                this.loginForm.username = '';
                this.loginForm.pin = '';
                this.startListeners();
                if (!isSuperAdmin) {
                    this.attachLicenseListener(rawCode);
                } else {
                    this.licenseStatus = 'active';
                }
                alert(`Đăng nhập thành công vào ${lic.storeName || rawCode}! Chào mừng ${this.currentUser.name}`);
            } catch (err) {
                console.error(err);
                alert('Lỗi kết nối hệ thống khi đăng nhập: ' + err.message);
            }
        },

        logout() {
            if (this.currentShift) {
                if (!confirm('Bạn đang có ca làm việc chưa kết ca! Bạn có chắc muốn đăng xuất?')) return;
            }
            this.stopListeners();
            this.currentUser = null;
            this.licenseStatus = 'unknown';
            this.showExpiryAlertModal = false;
            localStorage.removeItem('cukcuk_user');
            this.loginForm.username = '';
            this.loginForm.pin = '';
            this.selectedTable = null;
            this.currentOrder.items = [];
        },

        // ================= QUẢN LÝ CA LÀM VIỆC =================
        openShift() {
            if (!this.currentUser) { alert('Vui lòng đăng nhập trước!'); return; }
            if (Number(this.openShiftForm.initialCash) < 0) { alert('Tiền quỹ ban đầu không hợp lệ!'); return; }

            this.currentShift = {
                id: 'SHIFT_' + Date.now(),
                shiftName: this.openShiftForm.shiftName,
                cashier: this.currentUser.name,
                startTime: new Date().toISOString(),
                initialCash: Number(this.openShiftForm.initialCash) || 0,
                note: this.openShiftForm.note || ''
            };

            localStorage.setItem('cukcuk_shift', JSON.stringify(this.currentShift));
            this.tenantRef('currentShifts/' + this.currentUser.username).set(this.currentShift);

            alert(`Mở ca làm việc "${this.currentShift.shiftName}" thành công!`);
            this.showOpenShiftModal = false;
        },

        get shiftStats() {
            if (!this.currentShift) return { ordersCount: 0, cashIncome: 0, bankIncome: 0, expensesCash: 0, systemExpectedCash: 0 };

            const shiftStart = new Date(this.currentShift.startTime).getTime();
            const ordersInShift = this.ordersList.filter(o => new Date(o.timestamp).getTime() >= shiftStart);
            const cashIncome = ordersInShift.filter(o => o.paymentMethod === 'Tiền mặt').reduce((s, o) => s + (o.total || 0), 0);
            const bankIncome = ordersInShift.filter(o => o.paymentMethod !== 'Tiền mặt').reduce((s, o) => s + (o.total || 0), 0);

            const expensesInShift = this.cashFlowList
                .filter(c => c.type === 'CHI' && c.paymentMethod === 'Tiền mặt' && new Date(c.timestamp).getTime() >= shiftStart)
                .reduce((s, c) => s + (c.amount || 0), 0);

            const expectedCash = (this.currentShift.initialCash || 0) + cashIncome - expensesInShift;

            return {
                ordersCount: ordersInShift.length,
                cashIncome: cashIncome,
                bankIncome: bankIncome,
                expensesCash: expensesInShift,
                systemExpectedCash: expectedCash
            };
        },

        get filteredImportItems() {
            const list = this.importTab === 'sp' ? this.inventorySP : this.inventoryNVL;
            if (!this.importSearchQuery || this.importSearchQuery.trim() === '') return list;
            const kw = this.importSearchQuery.toLowerCase().trim();
            return list.filter(i => (i.name || '').toLowerCase().includes(kw));
        },

        get importTotalAmount() {
            return (this.importOrder.items || []).reduce((sum, item) => sum + (Number(item.qty || 0) * Number(item.price || 0)), 0);
        },

        openCloseShiftModalFunc() {
            if (!this.currentShift) { alert('Hiện tại chưa có ca làm việc nào đang mở!'); return; }
            this.closeShiftForm.actualCash = this.shiftStats.systemExpectedCash;
            this.closeShiftForm.note = '';
            this.showCloseShiftModal = true;
        },

        confirmCloseShift() {
            const stats = this.shiftStats;
            const actualCash = Number(this.closeShiftForm.actualCash) || 0;
            const diff = actualCash - stats.systemExpectedCash;

            const shiftReport = {
                ...this.currentShift,
                endTime: new Date().toISOString(),
                cashRevenue: stats.cashIncome,
                bankRevenue: stats.bankIncome,
                cashExpenses: stats.expensesCash,
                expectedCash: stats.systemExpectedCash,
                actualCash: actualCash,
                difference: diff,
                closeNote: this.closeShiftForm.note
            };

            this.tenantRef('shiftsHistory').push(shiftReport);
            if (this.currentUser) {
                this.tenantRef('currentShifts/' + this.currentUser.username).remove();
            }

            alert(`Kết ca thành công!\n- Tiền thực tế: ${actualCash.toLocaleString()}đ\n- Chênh lệch: ${diff >= 0 ? '+' : ''}${diff.toLocaleString()}đ`);
            const teleShift = `📊 <b>BÁO CÁO KẾT CA LÀM VIỆC</b>\n⏰ Ca: <b>${this.currentShift.shiftName}</b>\n👤 Thu ngân: <b>${this.currentShift.cashier}</b>\n💵 Doanh thu TM: <b>${stats.cashIncome.toLocaleString()}đ</b>\n💳 Chuyển khoản/QR: <b>${stats.bankIncome.toLocaleString()}đ</b>\n📉 Chi tiền mặt: <b>-${stats.expensesCash.toLocaleString()}đ</b>\n💰 Tiền két thực tế: <b>${actualCash.toLocaleString()}đ</b>\n⚠️ Chênh lệch két: <b>${(diff >= 0 ? '+' : '') + diff.toLocaleString()}đ</b>\n⏰ ${new Date().toLocaleString('vi-VN')}`;
            this.sendTelegramMessage(teleShift);
            this.currentShift = null;
            localStorage.removeItem('cukcuk_shift');
            this.showCloseShiftModal = false;
        },

        printCurrentShiftReceipt() {
            const stats = this.shiftStats;
            const actualCash = Number(this.closeShiftForm.actualCash) || 0;
            const diff = actualCash - stats.systemExpectedCash;

            this.selectedShiftToPrint = {
                shiftName: this.currentShift.shiftName,
                cashier: this.currentShift.cashier,
                startTime: this.currentShift.startTime,
                endTime: new Date().toISOString(),
                initialCash: this.currentShift.initialCash || 0,
                cashRevenue: stats.cashIncome,
                bankRevenue: stats.bankIncome,
                cashExpenses: stats.expensesCash,
                expectedCash: stats.systemExpectedCash,
                actualCash: actualCash,
                difference: diff,
                ordersCount: stats.ordersCount,
                closeNote: this.closeShiftForm.note || ''
            };

            this.showPrintShiftModal = true;
        },

        reprintShiftReceipt(sh) {
            this.selectedShiftToPrint = { ...sh };
            this.showPrintShiftModal = true;
        },

        executePrint() {
            window.print();
        },

        // Hàm gửi tin nhắn qua Bot Telegram API
        async sendTelegramMessage(text) {
            if (!this.storeSettings.enableTelegramNotify) return;
            const token = (this.storeSettings.telegramBotToken || '').trim();
            const chatId = (this.storeSettings.telegramChatId || '').trim();
            if (!token || !chatId) return;

            try {
                const url = `https://api.telegram.org/bot${token}/sendMessage`;
                await fetch(url, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        chat_id: chatId,
                        text: text,
                        parse_mode: 'HTML'
                    })
                });
            } catch (err) {
                console.error('Lỗi gửi Telegram:', err);
            }
        },

        // Hàm kiểm tra gửi tin nhắn thử nghiệm (Test Bot)
        async testTelegramBot() {
            const token = (this.storeSettings.telegramBotToken || '').trim();
            const chatId = (this.storeSettings.telegramChatId || '').trim();
            if (!token || !chatId) {
                alert('Vui lòng nhập đầy đủ Bot Token và Chat ID!');
                return;
            }
            const msg = `🔔 <b>[TEST HTSOFT POS]</b>\nKết nối Bot Telegram thông báo thành công!\n⏰ Thời gian: ${new Date().toLocaleString('vi-VN')}`;
            await this.sendTelegramMessage(msg);
            alert('Đã gửi tin nhắn test! Hãy kiểm tra nhóm Telegram của bạn.');
        },

        // ================= CÀI ĐẶT HỆ THỐNG & KHUYẾN MÃI =================
        saveStoreSettings() {
            this.tenantRef('settings/store').set(this.storeSettings);
            alert('Đã lưu cài đặt thông tin quán & mẫu in bill thành công!');
        },

        getVietQrUrl(amount = 0, note = '') {
            if (!this.storeSettings.bankCode || !this.storeSettings.bankAccount) return '';
            const desc = encodeURIComponent(note || 'Thanh toan HTSOFT POS');
            return `https://img.vietqr.io/image/${this.storeSettings.bankCode}-${this.storeSettings.bankAccount}-compact2.png?amount=${amount}&addInfo=${desc}&accountName=${encodeURIComponent(this.storeSettings.bankAccountName)}`;
        },

        openPromoModal() {
            this.isEditingPromo = false;
            const nowStr = new Date().toISOString().slice(0, 16);
            this.promoForm = {
                id: null,
                name: '',
                minOrderValue: 100000,
                discountPercent: 10,
                startDate: nowStr,
                endDate: '',
                isActive: true
            };
            this.showPromoModal = true;
        },

        openEditPromoModal(p) {
            this.isEditingPromo = true;
            this.promoForm = {
                id: p.id,
                name: p.name || '',
                minOrderValue: p.minOrderValue || 0,
                discountPercent: p.discountPercent || 0,
                startDate: p.startDate || '',
                endDate: p.endDate || '',
                isActive: p.isActive !== false && p.isActive !== 'false'
            };
            this.showPromoModal = true;
        },

        savePromotion() {
            if (!this.promoForm.name.trim()) { alert('Vui lòng nhập tên chương trình!'); return; }

            if (this.promoForm.startDate && this.promoForm.endDate) {
                if (new Date(this.promoForm.startDate) > new Date(this.promoForm.endDate)) {
                    alert('Thời gian bắt đầu không được lớn hơn thời gian kết thúc!');
                    return;
                }
            }

            const payload = {
                name: this.promoForm.name.trim(),
                minOrderValue: Number(this.promoForm.minOrderValue) || 0,
                discountPercent: Number(this.promoForm.discountPercent) || 0,
                startDate: this.promoForm.startDate || '',
                endDate: this.promoForm.endDate || '',
                isActive: this.promoForm.isActive
            };

            if (this.isEditingPromo) {
                this.tenantRef('promotions/' + this.promoForm.id).update(payload);
            } else {
                this.tenantRef('promotions').push(payload);
            }

            alert('Đã lưu chương trình khuyến mãi thành công!');
            this.showPromoModal = false;
        },

        deletePromotion(id) {
            if (confirm('Xóa chương trình khuyến mãi này?')) {
                this.tenantRef('promotions/' + id).remove();
            }
        },

        // ================= QUẢN LÝ NHÂN VIÊN =================
        openStaffModal() {
            this.isEditingStaff = false;
            this.staffForm = { id: null, name: '', role: 'Thu ngân', phone: '', username: '', pin: '1234' };
            this.showStaffModal = true;
        },

        openEditStaffModal(st) {
            this.isEditingStaff = true;
            this.staffForm = {
                id: st.id,
                name: st.name || '',
                role: st.role || 'Thu ngân',
                phone: st.phone || '',
                username: st.username || '',
                pin: String(st.pin || '')
            };
            this.showStaffModal = true;
        },

        saveStaff() {
            const name = (this.staffForm.name || '').trim();
            const username = (this.staffForm.username || '').trim().toLowerCase();
            const pin = String(this.staffForm.pin || '').trim();

            if (!name) { alert('Vui lòng nhập họ tên nhân viên!'); return; }
            if (!username || !pin) { alert('Vui lòng nhập tên đăng nhập và mã PIN!'); return; }

            const payload = {
                name: name,
                role: this.staffForm.role || 'Thu ngân',
                phone: (this.staffForm.phone || '').trim(),
                username: username,
                pin: pin
            };

            if (this.isEditingStaff) {
                this.tenantRef('staff/' + this.staffForm.id).update(payload);
            } else {
                this.tenantRef('staff').push(payload);
            }

            alert('Lưu thông tin nhân viên thành công!');
            this.showStaffModal = false;
        },

        deleteStaff(id) {
            if (confirm('Bạn có chắc muốn xóa nhân viên này?')) this.tenantRef('staff/' + id).remove();
        },

        logActivity(actionType, description) {
            const logPayload = {
                action: actionType,
                description: description,
                actorName: this.currentUser ? this.currentUser.name : 'Hệ thống',
                actorUsername: this.currentUser ? this.currentUser.username : 'system',
                actorRole: this.currentUser ? this.currentUser.role : 'Quản lý',
                timestamp: new Date().toISOString()
            };
            this.tenantRef('systemLogs').push(logPayload);

            const teleAlert = `⚠️ <b>CẢNH BÁO CAN THIỆP HỆ THỐNG</b>\n🚨 Hành động: <b>${actionType}</b>\n👤 Người thực hiện: <b>${logPayload.actorName}</b> (${logPayload.actorRole})\n📝 Chi tiết: ${description}\n⏰ ${new Date().toLocaleString('vi-VN')}`;
            this.sendTelegramMessage(teleAlert);
        },

        openCreateImportForm() {
            this.editingImportId = null;
            this.importOrder = { supplier: '', note: '', paymentMethod: 'Tiền mặt', items: [] };
            this.importViewMode = 'form';
        },

        openEditImportForm(h) {
            this.editingImportId = h.id;
            this.importOrder = {
                supplier: h.supplier || '',
                note: h.note || '',
                paymentMethod: h.paymentMethod || 'Tiền mặt',
                items: JSON.parse(JSON.stringify(h.items || []))
            };
            this.importViewMode = 'form';
        },

        deleteImportReceipt(h) {
            if (!confirm(`Bạn có chắc muốn xóa phiếu nhập từ NCC "${h.supplier}"?`)) return;

            (h.items || []).forEach(imp => {
                if (h.targetWarehouse && h.targetWarehouse.includes('Sản Phẩm')) {
                    const targetMenu = this.menuItems.find(m => m.id === imp.id);
                    if (targetMenu) {
                        const cur = Number(targetMenu.stock || 0);
                        this.tenantRef('menu/' + imp.id).update({ stock: Math.max(0, cur - Number(imp.qty)) });
                    }
                } else {
                    let target = this.inventoryNVL.find(i => i.id === imp.id);
                    if (target) {
                        const cur = Number(target.stock || 0);
                        this.tenantRef('inventoryNVL/' + target.id).update({ stock: Math.max(0, cur - Number(imp.qty)) });
                    }
                }
            });

            this.tenantRef('inventoryHistory/' + h.id).remove();
            alert('Đã xóa phiếu nhập kho thành công!');
        },

        clearAllLogs() {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chỉ tài khoản Quản lý mới có quyền xóa nhật ký!');
                return;
            }
            if (confirm('CẢNH BÁO: Bạn có chắc chắn muốn xóa TOÀN BỘ nhật ký thao tác hệ thống? Hành động này không thể hoàn tác!')) {
                this.tenantRef('systemLogs').remove();
                alert('Đã dọn sạch toàn bộ nhật ký thao tác!');
            }
        },

        deleteSingleLog(id) {
            if (!this.hasPermission(['Quản lý'])) return;
            if (confirm('Xóa dòng nhật ký này?')) {
                this.tenantRef('systemLogs/' + id).remove();
            }
        },

        // ================= POS & ORDER =================
        get filteredTables() {
            return this.selectedAreaFilter === 'Tất cả' ? this.tables : this.tables.filter(t => t.area === this.selectedAreaFilter);
        },

        get filteredMenu() {
            let items = this.menuItems;
            if (this.activeCategory !== 'Tất cả') items = items.filter(i => i.category === this.activeCategory);
            if (this.searchQuery.trim() !== '') items = items.filter(i => i.name.toLowerCase().includes(this.searchQuery.toLowerCase()));
            return items;
        },

        get totalRevenue() { return this.ordersList.reduce((sum, o) => sum + (o.total || 0), 0); },
        get totalOrdersCount() { return this.ordersList.length; },

        selectTable(table) {
            this.selectedTable = table;
            this.discountPercent = 0;
            this.discountAmount = 0;
            this.surcharge = 0;
            this.currentOrder.items = this.tableOrders[table.id] || [];
        },

        addToOrder(item) {
            if (!this.selectedTable) { alert('Vui lòng chọn một bàn trước khi gọi món!'); return; }

            const isTienAAA = (item.name || '').trim().toLowerCase() === 'tiền aaa';

            if (isTienAAA) {
                const newItem = { ...item, qty: 1, price: Number(item.price) || 0, note: '' };
                this.currentOrder.items.push(newItem);
                const newIndex = this.currentOrder.items.length - 1;

                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);

                this.openCustomPriceModal(newIndex);
                return;
            }

            // Nếu món có nhiều mức giá -> mở modal chọn giá
            if (item.hasVariants && Array.isArray(item.variants) && item.variants.length > 0) {
                this.selectingVariantItem = item;
                this.showVariantModal = true;
                return;
            }

            this.pushItemToOrder(item, item.name, Number(item.price || 0));
        },

        confirmAddVariant(menuItem, variant) {
            if (!this.selectedTable) return;
            const label = (variant.label || '').trim();
            const vPrice = Number(variant.price || 0);
            const displayName = label
                ? `${menuItem.name} (${label})`
                : `${menuItem.name} (${vPrice.toLocaleString()}đ)`;

            this.pushItemToOrder(menuItem, displayName, vPrice);
            this.showVariantModal = false;
            this.selectingVariantItem = null;
        },

        pushItemToOrder(baseItem, displayName, unitPrice) {
            let existing = this.currentOrder.items.find(
                i => i.name === displayName &&
                     Number(i.price) === Number(unitPrice) &&
                     !i.isGift &&
                     !(i.note && i.note.trim())
            );
            if (existing) {
                existing.qty++;
            } else {
                this.currentOrder.items.push({
                    ...baseItem,
                    name: displayName,
                    price: unitPrice,
                    qty: 1,
                    note: ''
                });
            }

            this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
            this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
        },

        openCustomPriceModal(index) {
            const item = this.currentOrder.items[index];
            if (!item) return;
            this.editingPriceIndex = index;
            this.customPriceInput = Number(item.price) || 0;
            this.showCustomPriceModal = true;
        },

        saveCustomPrice() {
            if (this.editingPriceIndex === null || !this.currentOrder.items[this.editingPriceIndex]) return;
            const priceVal = Math.max(0, Number(this.customPriceInput) || 0);
            this.currentOrder.items[this.editingPriceIndex].price = priceVal;

            if (this.selectedTable) {
                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            }

            this.showCustomPriceModal = false;
            this.editingPriceIndex = null;
        },

        openItemNoteModal(index) {
            const item = this.currentOrder.items[index];
            if (!item) return;
            this.editingItemNoteIndex = index;
            this.itemNoteText = item.note || '';
            this.showItemNoteModal = true;
        },

        toggleQuickNoteTag(tag) {
            let current = (this.itemNoteText || '').trim();
            let parts = current ? current.split(',').map(s => s.trim()).filter(Boolean) : [];
            const idx = parts.findIndex(p => p.toLowerCase() === tag.toLowerCase());
            if (idx !== -1) {
                parts.splice(idx, 1);
            } else {
                parts.push(tag);
            }
            this.itemNoteText = parts.join(', ');
        },

        saveItemNote() {
            if (this.editingItemNoteIndex === null) return;
            this.currentOrder.items[this.editingItemNoteIndex].note = (this.itemNoteText || '').trim();
            if (this.selectedTable) {
                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            }
            this.showItemNoteModal = false;
            this.editingItemNoteIndex = null;
        },

        updateQty(index, change) {
            this.currentOrder.items[index].qty += change;
            if (this.currentOrder.items[index].qty <= 0) this.currentOrder.items.splice(index, 1);
            if (this.selectedTable) {
                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            }
        },

        removeItem(index) {
            this.currentOrder.items.splice(index, 1);
            if (this.selectedTable) {
                this.tableOrders[this.selectedTable.id] = [...this.currentOrder.items];
                this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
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

            if (this.appliedVoucherInfo) {
                if (this.appliedVoucherInfo.type === 'discount') {
                    return (sub * (Number(this.appliedVoucherInfo.value) || 0)) / 100;
                } else if (this.appliedVoucherInfo.type === 'voucher') {
                    return Math.min(sub, Number(this.appliedVoucherInfo.value) || 0);
                }
            }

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

        get returnChange() {
            const given = Number(this.customerGivenMoney) || 0;
            const total = this.finalTotal();
            return Math.max(0, given - total);
        },

        saveTableOrder() {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn trước!'); return; }
            if (this.currentOrder.items.length === 0) { alert('Chưa có món nào để lưu order!'); return; }

            this.tenantRef('tables/' + this.selectedTable.id).update({ status: 'serving' });
            this.selectedTable.status = 'serving';
            this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);

            const savedTableName = this.selectedTable.name;
            alert(`Đã lưu order cho ${savedTableName}!`);

            this.selectedTable = null;
            this.currentOrder.items = [];
            this.currentTab = 'tables';
        },

        cancelOrder() {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn cần hủy order!'); return; }
            if (this.currentOrder.items.length === 0) { alert('Bàn này hiện chưa có món nào trong order!'); return; }

            if (!confirm(`Bạn có chắc chắn muốn HỦY TOÀN BỘ ORDER của ${this.selectedTable.name}?`)) return;

            const itemsSummary = this.currentOrder.items.map(i => `${i.qty}x ${i.name}`).join(', ');
            const tableName = this.selectedTable.name;

            this.tenantRef('tableOrders/' + this.selectedTable.id).remove();
            this.tenantRef('tables/' + this.selectedTable.id).update({ status: 'empty' });

            delete this.tableOrders[this.selectedTable.id];
            this.currentOrder.items = [];
            this.selectedTable.status = 'empty';
            this.currentTab = 'tables';

            this.logActivity('HỦY ORDER BÀN', `Hủy toàn bộ món đang gọi tại ${tableName}. Món hủy gồm: [${itemsSummary}]`);

            alert(`Đã hủy order của ${tableName}!`);
        },

        openPaymentModal() {
            if (!this.selectedTable || this.currentOrder.items.length === 0) {
                alert('Không có món nào trong order để thanh toán!');
                return;
            }
            this.discountPercent = 0;
            this.discountAmount = 0;
            this.discountType = 'percent';
            this.paymentMethod = 'Tiền mặt';
            this.orderNote = '';
            this.customerGivenMoney = this.finalTotal();
            this.showPaymentModal = true;
        },

        confirmCheckout() {
            if (!this.selectedTable || this.currentOrder.items.length === 0) return;

            let sub = this.subTotal();
            let finalAmt = this.finalTotal();
            let discVal = this.discountCalculated;

            // 1. Trừ kho tự động
            let exportedItems = [];
            this.currentOrder.items.forEach(cartItem => {
                if (cartItem.recipeList && Array.isArray(cartItem.recipeList)) {
                    cartItem.recipeList.forEach(recipeItem => {
                        let inv = this.inventoryNVL.find(i => i.id === recipeItem.invId);
                        if (inv) {
                            let totalDeduct = recipeItem.amount * cartItem.qty;
                            let newStock = Math.max(0, inv.stock - totalDeduct);
                            this.tenantRef('inventoryNVL/' + inv.id).update({ stock: newStock });
                            exportedItems.push({ id: inv.id, name: inv.name, qty: totalDeduct, unit: inv.unit });
                        }
                    });
                }

                let matchedSP = this.inventorySP.find(sp => sp.name.toLowerCase() === cartItem.name.toLowerCase());
                if (matchedSP) {
                    let currentStock = matchedSP.stock !== undefined ? Number(matchedSP.stock) : 0;
                    let newStockSP = Math.max(0, currentStock - cartItem.qty);
                    this.tenantRef('menu/' + matchedSP.id).update({ stock: newStockSP });
                    exportedItems.push({ id: matchedSP.id, name: matchedSP.name, qty: cartItem.qty, unit: matchedSP.unit });
                }
            });

            if (exportedItems.length > 0) {
                this.tenantRef('inventoryHistory').push({
                    type: 'XUAT',
                    targetWarehouse: 'Bán hàng POS',
                    supplier: 'Khách hàng (' + this.selectedTable.name + ')',
                    note: this.orderNote ? ('Bán hàng POS - ' + this.orderNote) : 'Bán hàng POS',
                    items: exportedItems,
                    timestamp: new Date().toISOString()
                });
            }

            const newOrderRef = this.tenantRef('orders').push();
            const orderId = newOrderRef.key;

            const orderData = {
                id: orderId,
                table: this.selectedTable.name,
                area: this.selectedTable.area,
                items: [...this.currentOrder.items],
                subTotal: sub,
                discount: discVal,
                total: finalAmt,
                paymentMethod: this.paymentMethod,
                note: this.appliedVoucherInfo ? (this.orderNote + ` [Áp dụng mã quà: ${this.appliedVoucherInfo.code}]`) : this.orderNote,
                cashier: this.currentUser ? this.currentUser.name : 'Thu ngân',
                timestamp: new Date().toISOString()
            };

            newOrderRef.set(orderData);
            this.tenantRef('tables/' + this.selectedTable.id).update({ status: 'empty' });
            this.tenantRef('tableOrders/' + this.selectedTable.id).remove();

            if (this.appliedVoucherInfo && this.appliedVoucherInfo.key) {
                if (this.appliedVoucherInfo.source === 'maps') {
                    this.tenantRef('vouchers/' + this.appliedVoucherInfo.key).remove();
                } else {
                    this.tenantRef('wonGifts/' + this.appliedVoucherInfo.key).update({
                        isUsed: true,
                        usedAt: new Date().toISOString(),
                        usedOrderId: orderId
                    });
                }
            }

            const itemsText = orderData.items.map(i => `• ${i.qty}x ${i.name}${i.note ? ` <i>(${i.note})</i>` : ''}`).join('\n');
            const voucherText = this.appliedVoucherInfo ? `\n🎁 Mã quà tặng: <b>${this.appliedVoucherInfo.code}</b> (${this.appliedVoucherInfo.name})` : '';
            const teleMsg = `💰 <b>ĐƠN HÀNG MỚI HOÀN TẤT</b>\n🏠 Quán: <b>${this.storeSettings.storeName}</b>\n🪑 Bàn: <b>${orderData.table}</b> (${orderData.area})\n💵 Tổng tiền: <b>${finalAmt.toLocaleString()}đ</b> (${orderData.paymentMethod})${voucherText}\n👤 Thu ngân: ${orderData.cashier}\n📋 Chi tiết:\n${itemsText}\n⏰ ${new Date().toLocaleString('vi-VN')}`;
            this.sendTelegramMessage(teleMsg);

            this.selectedBillToView = { ...orderData };
            this.showBillDetailModal = true;
            this.showPaymentModal = false;

            this.selectedTable.status = 'empty';
            this.selectedTable = null;
            this.currentOrder.items = [];
            this.appliedVoucherInfo = null;
            this.discountPercent = 0;
            this.discountAmount = 0;
            this.currentTab = 'tables';

            setTimeout(() => {
                this.printReceipt('final-bill-print-area');
            }, 300);
        },

        // ================= ĐỔI / GỘP / TÁCH BÀN =================
        openMoveTableModal() {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn cần chuyển!'); return; }
            const emptyTables = this.tables.filter(t => t.id !== this.selectedTable.id && t.status === 'empty');
            this.targetTableId = emptyTables.length > 0 ? emptyTables[0].id : '';
            this.showMoveModal = true;
        },
        confirmMoveTable() {
            if (!this.targetTableId || !this.selectedTable) { alert('Vui lòng chọn bàn đích!'); return; }
            const targetTbl = this.tables.find(t => t.id === this.targetTableId);
            if (!targetTbl) return;

            const currentItems = [...this.currentOrder.items];
            this.tenantRef('tableOrders/' + targetTbl.id).set(currentItems);
            this.tenantRef('tables/' + targetTbl.id).update({ status: 'serving' });
            targetTbl.status = 'serving';

            this.tenantRef('tableOrders/' + this.selectedTable.id).remove();
            this.tenantRef('tables/' + this.selectedTable.id).update({ status: 'empty' });
            this.selectedTable.status = 'empty';

            this.tableOrders[targetTbl.id] = currentItems;
            delete this.tableOrders[this.selectedTable.id];

            alert(`Đã chuyển toàn bộ món sang ${targetTbl.name}!`);
            this.showMoveModal = false;
            this.selectTable(targetTbl);
        },

        openMergeBillModal() {
            if (!this.selectedTable) { alert('Vui lòng chọn bàn chính!'); return; }
            const servingTables = this.tables.filter(t => t.id !== this.selectedTable.id && t.status === 'serving');
            if (servingTables.length === 0) { alert('Không có bàn nào khác đang phục vụ để gộp!'); return; }
            this.sourceTableIdForMerge = servingTables[0].id;
            this.showMergeModal = true;
        },
        confirmMergeBill() {
            if (!this.sourceTableIdForMerge || !this.selectedTable) return;
            const sourceTbl = this.tables.find(t => t.id === this.sourceTableIdForMerge);
            const sourceItems = this.tableOrders[this.sourceTableIdForMerge] || [];

            sourceItems.forEach(sItem => {
                let existing = this.currentOrder.items.find(i => i.name === sItem.name && !i.isGift && (i.note || '') === (sItem.note || ''));
                if (existing) existing.qty = Number(existing.qty) + Number(sItem.qty);
                else this.currentOrder.items.push({ ...sItem });
            });

            this.tenantRef('tableOrders/' + this.selectedTable.id).set(this.currentOrder.items);
            this.tenantRef('tables/' + this.selectedTable.id).update({ status: 'serving' });
            this.selectedTable.status = 'serving';

            this.tenantRef('tableOrders/' + this.sourceTableIdForMerge).remove();
            this.tenantRef('tables/' + this.sourceTableIdForMerge).update({ status: 'empty' });
            delete this.tableOrders[this.sourceTableIdForMerge];
            if (sourceTbl) sourceTbl.status = 'empty';

            alert(`Đã gộp món thành công vào ${this.selectedTable.name}!`);
            this.showMergeModal = false;
        },

        openSplitBillModal() {
            if (!this.selectedTable || this.currentOrder.items.length === 0) { alert('Chưa có món để tách!'); return; }
            this.splitItemIndices = [];
            const otherTables = this.tables.filter(t => t.id !== this.selectedTable.id);
            this.targetTableIdForSplit = otherTables.length > 0 ? otherTables[0].id : '';
            this.showSplitModal = true;
        },
        confirmSplitBill() {
            if (!this.targetTableIdForSplit || this.splitItemIndices.length === 0) {
                alert('Vui lòng chọn bàn và tích chọn món cần tách!');
                return;
            }
            const targetTbl = this.tables.find(t => t.id === this.targetTableIdForSplit);
            if (!targetTbl) return;

            const selectedIndices = this.splitItemIndices.map(Number);
            const itemsToMove = [];
            const remainingItems = [];

            this.currentOrder.items.forEach((item, idx) => {
                if (selectedIndices.includes(idx)) itemsToMove.push({ ...item });
                else remainingItems.push({ ...item });
            });

            let targetOrders = this.tableOrders[targetTbl.id] || [];
            itemsToMove.forEach(mItem => {
                let existing = targetOrders.find(i => i.name === mItem.name && !i.isGift && (i.note || '') === (mItem.note || ''));
                if (existing) existing.qty = Number(existing.qty) + Number(mItem.qty);
                else targetOrders.push({ ...mItem });
            });

            this.tenantRef('tableOrders/' + targetTbl.id).set(targetOrders);
            this.tenantRef('tables/' + targetTbl.id).update({ status: 'serving' });
            this.tableOrders[targetTbl.id] = targetOrders;

            this.currentOrder.items = remainingItems;
            this.tableOrders[this.selectedTable.id] = remainingItems;

            if (remainingItems.length === 0) {
                this.tenantRef('tableOrders/' + this.selectedTable.id).remove();
                this.tenantRef('tables/' + this.selectedTable.id).update({ status: 'empty' });
                this.selectedTable.status = 'empty';
            } else {
                this.tenantRef('tableOrders/' + this.selectedTable.id).set(remainingItems);
            }

            alert(`Đã tách món sang ${targetTbl.name}!`);
            this.showSplitModal = false;
        },

        // ================= QUẢN LÝ BÀN, KHU VỰC, DANH MỤC, MÓN =================
        openTableModal() { this.isEditingTable = false; this.tableForm = { id: null, name: '', area: this.areas[0] || 'Tầng trệt', status: 'empty' }; this.showTableModal = true; },
        openEditTableModal(t) { this.isEditingTable = true; this.tableForm = { ...t }; this.showTableModal = true; },
        saveTable() {
            if (!this.tableForm.name.trim()) { alert('Vui lòng nhập tên bàn!'); return; }
            if (this.isEditingTable) {
                this.tenantRef('tables/' + this.tableForm.id).update({ name: this.tableForm.name, area: this.tableForm.area });
            } else {
                this.tenantRef('tables').push({ name: this.tableForm.name, area: this.tableForm.area, status: 'empty' });
            }
            this.showTableModal = false;
        },
        deleteTable(id) { if (confirm('Bạn có chắc muốn xóa bàn này?')) this.tenantRef('tables/' + id).remove(); },

        openAreaModal() { this.newAreaName = ''; this.showAreaModal = true; },
        saveArea() {
            let name = this.newAreaName.trim();
            if (!name) { alert('Vui lòng nhập tên khu vực!'); return; }
            if (this.areas.includes(name)) { alert('Khu vực đã tồn tại!'); return; }
            this.areas.push(name);
            this.tenantRef('areas').set(this.areas);
            this.showAreaModal = false;
        },
        deleteArea(name) {
            if (confirm(`Xóa khu vực "${name}"?`)) {
                this.areas = this.areas.filter(a => a !== name);
                this.tenantRef('areas').set(this.areas);
            }
        },

        openCategoryModal() { this.isEditingCategory = false; this.categoryInputName = ''; this.showCategoryModal = true; },
        openEditCategoryModal(cat) { if (cat === 'Tất cả') return; this.isEditingCategory = true; this.categoryOldName = cat; this.categoryInputName = cat; this.showCategoryModal = true; },
        saveCategory() {
            let name = this.categoryInputName.trim();
            if (!name || name === 'Tất cả') return;
            let list = this.categories.filter(c => c !== 'Tất cả');

            if (this.isEditingCategory) {
                let idx = list.indexOf(this.categoryOldName);
                if (idx !== -1) list[idx] = name;
                this.menuItems.forEach(item => {
                    if (item.category === this.categoryOldName) this.tenantRef('menu/' + item.id).update({ category: name });
                });
            } else {
                if (!list.includes(name)) list.push(name);
            }

            this.tenantRef('categories').set(list);
            this.categories = ['Tất cả', ...list];
            this.showCategoryModal = false;
        },
        deleteCategory(cat) {
            if (cat === 'Tất cả') return;
            if (confirm(`Xóa danh mục "${cat}"?`)) {
                let list = this.categories.filter(c => c !== 'Tất cả' && c !== cat);
                this.tenantRef('categories').set(list);
                this.categories = ['Tất cả', ...list];
            }
        },

        openMenuModal() {
            this.isEditingMenu = false;
            this.menuForm = {
                id: null,
                name: '',
                image: '',
                category: 'Café',
                price: 25000,
                unit: 'ly',
                hasVariants: false,
                variants: [{ label: '', price: 60000 }],
                recipeList: []
            };
            this.showMenuModal = true;
        },
        openEditMenuModal(m) {
            this.isEditingMenu = true;
            const hasVars = !!(m.hasVariants && Array.isArray(m.variants) && m.variants.length > 0);
            this.menuForm = {
                id: m.id,
                name: m.name,
                image: m.image || '',
                category: m.category,
                price: m.price || 0,
                unit: m.unit || 'ly',
                hasVariants: hasVars,
                variants: hasVars
                    ? m.variants.map(v => ({ label: v.label || '', price: Number(v.price) || 0 }))
                    : [{ label: '', price: Number(m.price) || 0 }],
                recipeList: m.recipeList ? [...m.recipeList] : []
            };
            this.showMenuModal = true;
        },
        addVariantRow() {
            if (!Array.isArray(this.menuForm.variants)) this.menuForm.variants = [];
            this.menuForm.variants.push({ label: '', price: 0 });
        },
        removeVariantRow(index) {
            this.menuForm.variants.splice(index, 1);
            if (this.menuForm.variants.length === 0) {
                this.menuForm.variants.push({ label: '', price: 0 });
            }
        },
        addRecipeRow() { this.menuForm.recipeList.push({ invId: '', amount: 1 }); },
        removeRecipeRow(index) { this.menuForm.recipeList.splice(index, 1); },
        saveMenu() {
            if (!this.menuForm.name.trim()) { alert('Vui lòng nhập tên món!'); return; }

            let cleanVariants = [];
            let defaultPrice = Number(this.menuForm.price) || 0;

            if (this.menuForm.hasVariants) {
                cleanVariants = (this.menuForm.variants || [])
                    .map(v => ({ label: String(v.label || '').trim(), price: Number(v.price) || 0 }))
                    .filter(v => v.price > 0);

                if (cleanVariants.length === 0) {
                    alert('Vui lòng nhập ít nhất 1 mức giá hợp lệ (> 0)!');
                    return;
                }
                defaultPrice = Math.min(...cleanVariants.map(v => v.price));
            }

            let payload = {
                name: this.menuForm.name.trim(),
                image: (this.menuForm.image || '').trim(),
                category: this.menuForm.category,
                price: defaultPrice,
                unit: (this.menuForm.unit || 'ly').trim(),
                hasVariants: !!this.menuForm.hasVariants,
                variants: this.menuForm.hasVariants ? cleanVariants : [],
                recipeList: this.menuForm.recipeList || []
            };
            if (this.isEditingMenu) this.tenantRef('menu/' + this.menuForm.id).update(payload);
            else this.tenantRef('menu').push(payload);
            this.showMenuModal = false;
        },
        deleteMenuItem(id) { if (confirm('Xóa món này?')) this.tenantRef('menu/' + id).remove(); },

        // ================= EXCEL THỰC ĐƠN =================
        downloadMenuTemplate() {
            const data = [
                { "Tên món (*)": "Cà phê sữa đá", "Danh mục (*)": "Café", "Giá bán (*)": 25000, "Đơn vị tính": "ly", "Link hình ảnh": "" },
                { "Tên món (*)": "Trà đào cam sả", "Danh mục (*)": "Trà", "Giá bán (*)": 30000, "Đơn vị tính": "ly", "Link hình ảnh": "" }
            ];
            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "ThucDon");
            XLSX.writeFile(wb, "Mau_Nhap_Thuc_Don.xlsx");
        },
        exportMenuToExcel() {
            if (this.menuItems.length === 0) return;
            const data = this.menuItems.map(i => ({ "Tên món": i.name, "Danh mục": i.category, "Giá bán": i.price, "Đơn vị tính": i.unit || 'ly', "Link hình ảnh": i.image || '' }));
            const ws = XLSX.utils.json_to_sheet(data);
            const wb = XLSX.utils.book_new();
            XLSX.utils.book_append_sheet(wb, ws, "ThucDon");
            XLSX.writeFile(wb, `ThucDon_${new Date().toISOString().slice(0, 10)}.xlsx`);
        },
        importMenuFromExcel(event) {
            const file = event.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (e) => {
                try {
                    const data = new Uint8Array(e.target.result);
                    const wb = XLSX.read(data, { type: 'array' });
                    const rows = XLSX.utils.sheet_to_json(wb.Sheets[wb.SheetNames[0]]);
                    rows.forEach(r => {
                        const name = r["Tên món (*)"] || r["Tên món"];
                        const price = Number(r["Giá bán (*)"] || r["Giá bán"] || 0);
                        const category = r["Danh mục (*)"] || r["Danh mục"] || "Café";
                        const unit = r["Đơn vị tính"] || "ly";
                        const image = r["Link hình ảnh"] || "";
                        if (name) this.tenantRef('menu').push({ name: String(name).trim(), price, category: String(category).trim(), unit: String(unit).trim(), image: String(image).trim(), hasVariants: false, variants: [], recipeList: [] });
                    });
                    alert(`Nhập thành công ${rows.length} món!`);
                } catch (err) { alert('Lỗi đọc file Excel!'); }
                event.target.value = '';
            };
            reader.readAsArrayBuffer(file);
        },

        // ================= QR CODE & DUYỆT ĐƠN KHÁCH TỰ ĐẶT =================
        getTableQrUrl(table) {
            const currentUrl = window.location.href.split('?')[0].split('#')[0];
            const basePath = currentUrl.substring(0, currentUrl.lastIndexOf('/'));

            let tableParam = '';
            if (typeof table === 'object' && table !== null) {
                tableParam = table.id || (table.name ? table.name.replace(/\s+/g, '_') : '');
            } else {
                tableParam = String(table || '');
            }

            const tid = this.getTenantId();
            return `${basePath}/khachorder.html?tenant=${encodeURIComponent(tid)}&tableId=${encodeURIComponent(tableParam)}`;
        },

        openTableQrModal(table) {
            this.selectedTableForQr = table;
            this.showQrModal = true;
        },

        printQrCode() {
            window.print();
        },

        acceptCustomerOrder(order) {
            const targetTableId = order.tableId;

            this.tenantRef('tables/' + targetTableId).update({ status: 'serving' });

            let currentTableItems = this.tableOrders[targetTableId] || [];
            order.items.forEach(newItem => {
                let exist = currentTableItems.find(i => i.name === newItem.name && !i.isGift && (i.note || '') === (newItem.note || ''));
                if (exist) {
                    exist.qty = Number(exist.qty) + Number(newItem.qty);
                } else {
                    currentTableItems.push({ ...newItem });
                }
            });

            this.tenantRef('tableOrders/' + targetTableId).set(currentTableItems);
            this.tenantRef('pendingOrders/' + targetTableId).update({ status: 'serving' });

            setTimeout(() => {
                this.tenantRef('pendingOrders/' + targetTableId).remove();
            }, 15000);

            alert(`Đã tiếp nhận đơn của ${order.tableName}! Món đã được lưu vào bàn.`);
            this.showCustomerOrderModal = false;
        },

        rejectCustomerOrder(order) {
            if (confirm(`Hủy yêu cầu gọi món của ${order.tableName}?`)) {
                this.tenantRef('pendingOrders/' + order.tableId).remove();
            }
        },

        // ================= XỬ LÝ LỊCH SỬ HÓA ĐƠN =================
        viewBillDetail(b) {
            this.selectedBillToView = b;
            this.showBillDetailModal = true;
        },

        printReceipt(areaId) {
            const el = document.getElementById(areaId);
            if (!el) {
                window.print();
                return;
            }

            const billContent = el.innerHTML;
            const is58mm = this.storeSettings?.paperSize === '58mm';
            const pageWidth = is58mm ? '58mm' : '80mm';
            const contentWidth = is58mm ? '52mm' : '74mm';

            const iframe = document.createElement('iframe');
            iframe.style.position = 'fixed';
            iframe.style.right = '0';
            iframe.style.bottom = '0';
            iframe.style.width = '0';
            iframe.style.height = '0';
            iframe.style.border = '0';
            document.body.appendChild(iframe);

            const doc = iframe.contentWindow.document;
            doc.open();
            doc.write(`
                <!DOCTYPE html>
                <html>
                <head>
                    <meta charset="UTF-8">
                    <title>In Phiếu</title>
                    <style>
                        @page {
                            size: ${pageWidth} auto;
                            margin: 0mm 2mm;
                        }
                        * {
                            box-sizing: border-box;
                            color: #000000 !important;
                            border-color: #000000 !important;
                            text-shadow: none !important;
                            -webkit-print-color-adjust: exact !important;
                            print-color-adjust: exact !important;
                        }
                        body {
                            font-family: 'Arial', 'Helvetica', sans-serif !important;
                            width: ${contentWidth};
                            margin: 0 auto;
                            padding: 4px 0;
                            background: #ffffff !important;
                            font-size: 12px;
                            font-weight: 700;
                            line-height: 1.35;
                        }
                        .space-y-3 > * + * { margin-top: 8px; }
                        .space-y-1 > * + * { margin-top: 4px; }
                        .space-y-0\\.5 > * + * { margin-top: 2px; }
                        .flex { display: flex; }
                        .flex-col { flex-direction: column; }
                        .justify-between { justify-content: space-between; }
                        .items-center { align-items: center; }
                        .items-start { align-items: flex-start; }
                        .text-center { text-align: center; }
                        .uppercase { text-transform: uppercase; }
                        .italic { font-style: italic; }
                        .whitespace-nowrap { white-space: nowrap; }
                        .pt-1 { padding-top: 4px; }
                        .pt-1\\.5 { padding-top: 6px; }
                        .pt-2 { padding-top: 8px; }
                        .pb-2 { padding-bottom: 8px; }
                        .py-2 { padding-top: 6px; padding-bottom: 6px; }
                        .mt-1 { margin-top: 4px; }
                        .mb-1 { margin-bottom: 4px; }

                        .border-b { border-bottom: 1px dashed #000000 !important; }
                        .border-t { border-top: 1px dashed #000000 !important; }
                        .border-y { border-top: 1px dashed #000000 !important; border-bottom: 1px dashed #000000 !important; }

                        h3 {
                            margin: 0 0 2px 0;
                            font-size: 15px !important;
                            font-weight: 900 !important;
                        }
                        .text-sm { font-size: 14px !important; font-weight: 900 !important; }
                        .text-xs { font-size: 12px !important; font-weight: 700 !important; }
                        .text-\\[11px\\] { font-size: 11px !important; font-weight: 700 !important; }
                        .text-\\[10px\\] { font-size: 10.5px !important; font-weight: 700 !important; }
                        strong, .font-black, .font-extrabold, .font-bold { font-weight: 900 !important; }

                        img {
                            width: 125px !important;
                            height: 125px !important;
                            display: block;
                            margin: 4px auto;
                            padding: 2px;
                            border: 1px solid #000000 !important;
                            filter: contrast(200%) grayscale(100%) !important;
                            image-rendering: pixelated !important;
                        }
                    </style>
                </head>
                <body>
                    ${billContent}
                </body>
                </html>
            `);
            doc.close();

            const triggerPrint = () => {
                iframe.contentWindow.focus();
                iframe.contentWindow.print();
                setTimeout(() => {
                    if (document.body.contains(iframe)) {
                        document.body.removeChild(iframe);
                    }
                }, 1000);
            };

            const images = doc.images;
            if (images.length > 0) {
                let loadedCount = 0;
                const total = images.length;
                const checkDone = () => {
                    loadedCount++;
                    if (loadedCount >= total) triggerPrint();
                };

                for (let i = 0; i < total; i++) {
                    if (images[i].complete) checkDone();
                    else {
                        images[i].onload = checkDone;
                        images[i].onerror = checkDone;
                    }
                }

                setTimeout(() => {
                    if (loadedCount < total) triggerPrint();
                }, 1500);
            } else {
                setTimeout(triggerPrint, 250);
            }
        },

        printTemporaryBill() {
            if (!this.selectedTable || this.currentOrder.items.length === 0) {
                alert('Không có dữ liệu hóa đơn!');
                return;
            }
            this.showBillModal = true;
        },

        deleteOrderHistory(orderId) {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chỉ tài khoản Quản lý mới có quyền xóa hóa đơn!');
                return;
            }
            if (confirm('Bạn có chắc chắn muốn xóa hóa đơn này khỏi hệ thống?')) {
                const order = this.ordersList.find(o => o.id === orderId);
                const orderInfo = order ? `Bàn: ${order.table}, Tổng tiền: ${Number(order.total || 0).toLocaleString()}đ` : `Mã: ${orderId}`;

                this.tenantRef('orders/' + orderId).remove();
                this.logActivity('XÓA HÓA ĐƠN', `Xóa vĩnh viễn hóa đơn (${orderInfo})`);

                alert('Đã xóa hóa đơn thành công!');
                this.showBillDetailModal = false;
            }
        },

        openEditBillModal(b) {
            if (!this.hasPermission(['Quản lý'])) {
                alert('Chỉ tài khoản Quản lý mới có quyền sửa hóa đơn!');
                return;
            }
            this.editingBillForm = {
                id: b.id,
                table: b.table || '',
                paymentMethod: b.paymentMethod || 'Tiền mặt',
                total: b.total || 0,
                note: b.note || '',
                discount: b.discount || 0,
                subTotal: b.subTotal || b.total || 0
            };
            this.showEditBillModal = true;
        },

        saveEditedBill() {
            if (!this.editingBillForm.id) return;

            this.tenantRef('orders/' + this.editingBillForm.id).update({
                table: this.editingBillForm.table,
                paymentMethod: this.editingBillForm.paymentMethod,
                total: Number(this.editingBillForm.total) || 0,
                note: this.editingBillForm.note || ''
            });

            this.logActivity('SỬA HÓA ĐƠN', `Chỉnh sửa hóa đơn mã [${this.editingBillForm.id}] -> Bàn: ${this.editingBillForm.table}, PT: ${this.editingBillForm.paymentMethod}, Tiền mới: ${Number(this.editingBillForm.total).toLocaleString()}đ`);

            alert('Đã cập nhật hóa đơn thành công!');
            this.showEditBillModal = false;

            if (this.selectedBillToView && this.selectedBillToView.id === this.editingBillForm.id) {
                this.selectedBillToView.table = this.editingBillForm.table;
                this.selectedBillToView.paymentMethod = this.editingBillForm.paymentMethod;
                this.selectedBillToView.total = Number(this.editingBillForm.total) || 0;
                this.selectedBillToView.note = this.editingBillForm.note || '';
            }
        },

        get filteredOrdersList() {
            let list = [...this.ordersList].reverse();

            if (this.currentUser && this.currentUser.role === 'Thu ngân') {
                const todayStr = new Date().toLocaleDateString('en-CA');
                list = list.filter(o => {
                    const orderDate = o.timestamp ? new Date(o.timestamp).toLocaleDateString('en-CA') : '';
                    const isToday = orderDate === todayStr;
                    const isMyOrder = o.cashier === this.currentUser.name || o.cashier === this.currentUser.username;
                    return isToday && isMyOrder;
                });
            }

            if (this.historyFilterKeyword.trim() !== '') {
                const kw = this.historyFilterKeyword.toLowerCase().trim();
                list = list.filter(o => {
                    const matchTable = (o.table || '').toLowerCase().includes(kw);
                    const matchId = (o.id || '').toLowerCase().includes(kw);
                    const matchNote = (o.note || '').toLowerCase().includes(kw);
                    const matchCashier = (o.cashier || '').toLowerCase().includes(kw);
                    const matchItems = (o.items || []).some(item => (item.name || '').toLowerCase().includes(kw));
                    return matchTable || matchId || matchNote || matchCashier || matchItems;
                });
            }

            if (this.historyFilterDate) {
                list = list.filter(o => {
                    const orderDate = o.timestamp ? new Date(o.timestamp).toLocaleDateString('en-CA') : '';
                    return orderDate === this.historyFilterDate;
                });
            }

            if (this.historyFilterPayment !== 'Tất cả') {
                list = list.filter(o => o.paymentMethod === this.historyFilterPayment);
            }

            return list;
        },

        // ================= KHO, ĐƠN VỊ TÍNH, NHÀ CUNG CẤP =================
        openUnitModal() { this.newUnitName = ''; this.showUnitModal = true; },
        saveUnit() {
            let u = this.newUnitName.trim();
            if (u && !this.unitsList.includes(u)) {
                this.unitsList.push(u);
                this.tenantRef('units').set(this.unitsList);
                this.showUnitModal = false;
            }
        },
        deleteUnit(u) { if (confirm(`Xóa ĐVT "${u}"?`)) { this.unitsList = this.unitsList.filter(x => x !== u); this.tenantRef('units').set(this.unitsList); } },

        openInventoryModal(type = 'nvl') { this.invForm = { id: null, name: '', stock: 100, unit: this.unitsList[0] || 'g', type }; this.showInventoryModal = true; },
        saveInventory() {
            if (!this.invForm.name.trim()) return;
            let targetRef = this.invForm.type === 'sp' ? 'inventorySP' : 'inventoryNVL';
            this.tenantRef(targetRef).push({ name: this.invForm.name.trim(), stock: Number(this.invForm.stock) || 0, unit: this.invForm.unit });
            this.showInventoryModal = false;
        },
        deleteInventory(id, type = 'nvl') {
            if (confirm('Xóa mặt hàng này?')) this.tenantRef((type === 'sp' ? 'inventorySP' : 'inventoryNVL') + '/' + id).remove();
        },

        addToImportList(item) {
            let exist = this.importOrder.items.find(i => i.id === item.id);
            if (exist) exist.qty++;
            else this.importOrder.items.push({ id: item.id, name: item.name, qty: 1, unit: item.unit || 'g' });
        },
        removeFromImportList(index) { this.importOrder.items.splice(index, 1); },
        confirmImportGoods() {
            if (!this.importOrder.supplier) { alert('Vui lòng chọn Nhà cung cấp!'); return; }
            if (!this.importOrder.items.length) { alert('Chưa có mặt hàng nào trong phiếu nhập!'); return; }

            this.importOrder.items.forEach(imp => {
                if (this.importTab === 'sp') {
                    const targetMenu = this.menuItems.find(m => m.id === imp.id);
                    const currentStock = targetMenu && targetMenu.stock ? Number(targetMenu.stock) : 0;
                    this.tenantRef('menu/' + imp.id).update({ stock: currentStock + Number(imp.qty) });
                } else {
                    let target = this.inventoryNVL.find(i => i.id === imp.id);
                    if (target) {
                        this.tenantRef('inventoryNVL/' + target.id).update({ stock: Number(target.stock) + Number(imp.qty) });
                    }
                }
            });

            const totalMoney = this.importTotalAmount;
            const payload = {
                type: 'NHAP',
                targetWarehouse: this.importTab === 'sp' ? 'Kho Sản Phẩm (Thực đơn)' : 'Kho Nguyên Vật Liệu',
                supplier: this.importOrder.supplier,
                note: this.importOrder.note || '',
                paymentMethod: this.importOrder.paymentMethod || 'Tiền mặt',
                totalAmount: totalMoney,
                items: [...this.importOrder.items],
                timestamp: new Date().toISOString()
            };

            if (this.editingImportId) {
                this.tenantRef('inventoryHistory/' + this.editingImportId).update(payload);
                alert('Cập nhật phiếu nhập kho thành công!');
            } else {
                this.tenantRef('inventoryHistory').push(payload);
                alert(`Lập phiếu nhập kho thành công! Tổng tiền: ${totalMoney.toLocaleString()}đ`);
            }

            if (this.importOrder.paymentMethod === 'Tiền mặt' && totalMoney > 0 && !this.editingImportId) {
                this.tenantRef('cashFlow').push({
                    type: 'CHI',
                    category: 'Mua nguyên vật liệu ngoài',
                    amount: totalMoney,
                    recipient: this.importOrder.supplier,
                    note: this.importOrder.note.trim() || `Thanh toán nhập kho từ NCC ${this.importOrder.supplier}`,
                    paymentMethod: 'Tiền mặt',
                    created_by: this.currentUser ? this.currentUser.name : 'Quản lý',
                    timestamp: new Date().toISOString()
                });
            }

            this.importViewMode = 'list';
            this.importOrder = { supplier: '', note: '', paymentMethod: 'Tiền mặt', items: [] };
            this.editingImportId = null;
        },

        openSupplierModal() { this.isEditingSupplier = false; this.supplierForm = { id: null, name: '', phone: '', address: '', note: '' }; this.showSupplierModal = true; },
        openEditSupplierModal(s) { this.isEditingSupplier = true; this.supplierForm = { ...s }; this.showSupplierModal = true; },
        saveSupplier() {
            if (!this.supplierForm.name.trim()) return;
            let payload = { name: this.supplierForm.name.trim(), phone: this.supplierForm.phone || '', address: this.supplierForm.address || '', note: this.supplierForm.note || '' };
            if (this.isEditingSupplier) this.tenantRef('suppliers/' + this.supplierForm.id).update(payload);
            else this.tenantRef('suppliers').push(payload);
            this.showSupplierModal = false;
        },
        deleteSupplier(id) { if (confirm('Xóa NCC này?')) this.tenantRef('suppliers/' + id).remove(); },

        get xntReport() {
            let allItems = [
                ...this.inventoryNVL.map(i => ({ ...i, typeName: 'Nguyên vật liệu', isNVL: true })),
                ...this.inventorySP.map(i => ({ ...i, typeName: 'Hàng bán sẵn', isNVL: false }))
            ];

            if (this.xntSearchKeyword && this.xntSearchKeyword.trim() !== '') {
                const kw = this.xntSearchKeyword.toLowerCase().trim();
                allItems = allItems.filter(i => (i.name || '').toLowerCase().includes(kw));
            }

            return allItems.map(item => {
                let totalImport = 0, totalExport = 0;
                this.inventoryHistory.forEach(h => {
                    (h.items || []).forEach(it => {
                        if (it.id === item.id || (it.name && it.name.trim().toLowerCase() === item.name.trim().toLowerCase())) {
                            const qty = Number(it.qty || 0);
                            if (h.type === 'NHAP') totalImport += qty;
                            else if (h.type === 'XUAT') totalExport += qty;
                        }
                    });
                });

                const currentStock = Number(item.stock || 0);
                let initialStock = Math.max(0, currentStock - totalImport + totalExport);

                return {
                    id: item.id,
                    name: item.name,
                    unit: item.unit || 'g',
                    typeName: item.typeName,
                    isNVL: item.isNVL,
                    initialStock: initialStock,
                    importStock: totalImport,
                    exportStock: totalExport,
                    currentStock: currentStock
                };
            });
        },

        // ================= SỔ QUỸ THU CHI =================
        get filteredCashFlowList() {
            const posIncomeRows = (this.ordersList || []).map(order => ({
                id: 'POS_' + order.id,
                type: 'THU',
                category: 'Thu tiền bán hàng POS',
                amount: Number(order.total) || 0,
                recipient: order.table ? `Bàn: ${order.table}` : 'Khách lẻ POS',
                paymentMethod: order.paymentMethod || 'Tiền mặt',
                note: order.note ? `Hóa đơn POS (${order.note})` : 'Hóa đơn bán hàng POS tự động',
                timestamp: order.timestamp || new Date().toISOString(),
                cashier: order.cashier || 'Thu ngân',
                created_by: order.cashier || 'Thu ngân',
                isPosOrder: true
            }));

            let list = [...(this.cashFlowList || []), ...posIncomeRows].sort((a, b) => {
                return new Date(b.timestamp) - new Date(a.timestamp);
            });

            if (this.currentUser && this.currentUser.role === 'Thu ngân') {
                const todayStr = new Date().toLocaleDateString('en-CA');
                list = list.filter(c => {
                    const flowDate = c.timestamp ? new Date(c.timestamp).toLocaleDateString('en-CA') : '';
                    const isToday = flowDate === todayStr;
                    const isMyFlow = (c.created_by === this.currentUser.name || c.created_by === this.currentUser.username ||
                        c.cashier === this.currentUser.name || c.cashier === this.currentUser.username);
                    return isToday && isMyFlow;
                });
            }

            if (this.cashFlowFilterType && this.cashFlowFilterType !== 'Tất cả') {
                list = list.filter(c => c.type === this.cashFlowFilterType);
            }
            if (this.cashFlowFilterCategory && this.cashFlowFilterCategory !== 'Tất cả') {
                list = list.filter(c => c.category === this.cashFlowFilterCategory);
            }
            if (this.cashFlowFilterDate) {
                list = list.filter(c => {
                    const flowDate = c.timestamp ? new Date(c.timestamp).toLocaleDateString('en-CA') : '';
                    return flowDate === this.cashFlowFilterDate;
                });
            }

            return list;
        },

        get totalAutoPosIncome() {
            return this.filteredCashFlowList
                .filter(c => c.type === 'THU' && c.isPosOrder)
                .reduce((sum, o) => sum + (Number(o.amount) || 0), 0);
        },

        get totalManualIncome() {
            return this.filteredCashFlowList
                .filter(c => c.type === 'THU' && !c.isPosOrder)
                .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
        },

        get totalExpenses() {
            return this.filteredCashFlowList
                .filter(c => c.type === 'CHI')
                .reduce((sum, c) => sum + (Number(c.amount) || 0), 0);
        },

        get netCashBalance() {
            return (this.totalAutoPosIncome + this.totalManualIncome) - this.totalExpenses;
        },

        get suppliersWithDebt() {
            const list = this.suppliersList || [];
            const rawHistory = this.inventoryHistory;
            const history = Array.isArray(rawHistory)
                ? rawHistory
                : (rawHistory ? Object.keys(rawHistory).map(k => ({ id: k, ...rawHistory[k] })) : []);

            const rawCashFlow = this.cashFlowList;
            const cashFlows = Array.isArray(rawCashFlow)
                ? rawCashFlow
                : (rawCashFlow ? Object.keys(rawCashFlow).map(k => ({ id: k, ...rawCashFlow[k] })) : []);

            return list.map(sup => {
                let totalImport = 0;
                let totalDebt = 0;
                const supName = (sup.name || '').trim().toLowerCase();

                history.forEach(h => {
                    const hSupplier = (h.supplier || '').trim().toLowerCase();
                    if (h.type === 'NHAP' && hSupplier === supName) {
                        const amt = Number(h.totalAmount || 0);
                        totalImport += amt;

                        const method = (h.paymentMethod || '').trim().toLowerCase();
                        if (method.includes('công nợ') || method === 'công nợ' || (method !== 'tiền mặt' && method !== 'tien mat')) {
                            totalDebt += amt;
                        }
                    }
                });

                cashFlows.forEach(cf => {
                    const cfRecipient = (cf.recipient || '').trim().toLowerCase();
                    if (cf.type === 'CHI' && cfRecipient === supName) {
                        totalDebt -= Number(cf.amount || 0);
                    }
                });

                return {
                    ...sup,
                    totalImport: totalImport,
                    currentDebt: Math.max(0, totalDebt)
                };
            });
        },

        paySupplierDebt(sup) {
            const debt = sup.currentDebt || 0;
            if (debt <= 0) {
                alert(`Nhà cung cấp "${sup.name}" hiện không có công nợ cần thanh toán!`);
                return;
            }

            const payAmount = prompt(`Nhập số tiền muốn thanh toán công nợ cho "${sup.name}":`, debt);
            if (!payAmount || isNaN(payAmount) || Number(payAmount) <= 0) return;

            const amount = Number(payAmount);
            if (amount > debt) {
                if (!confirm(`Số tiền trả (${amount.toLocaleString()}đ) lớn hơn số nợ hiện tại (${debt.toLocaleString()}đ). Bạn có muốn tiếp tục?`)) return;
            }

            this.tenantRef('cashFlow').push({
                type: 'CHI',
                category: 'Mua nguyên vật liệu ngoài',
                amount: amount,
                recipient: sup.name,
                note: `Thanh toán trả công nợ nhà cung cấp ${sup.name}`,
                paymentMethod: 'Tiền mặt',
                created_by: this.currentUser ? this.currentUser.name : 'Quản lý',
                timestamp: new Date().toISOString()
            });

            alert(`Thanh toán thành công ${amount.toLocaleString()}đ tiền nợ cho ${sup.name}!`);
        },

        openCashFlowModal(type = 'CHI') {
            this.isEditingCashFlow = false;
            this.cashFlowForm = { id: null, type, category: type === 'CHI' ? this.expenseCategories[0] : this.incomeCategories[1], amount: 0, recipient: '', note: '', paymentMethod: 'Tiền mặt' };
            this.showCashFlowModal = true;
        },

        openEditCashFlowModal(c) {
            this.isEditingCashFlow = true;
            this.cashFlowForm = { ...c };
            this.showCashFlowModal = true;
        },

        openEditStockModal(row) {
            this.editStockForm = {
                id: row.id,
                name: row.name,
                stock: row.currentStock || 0,
                isNVL: row.isNVL
            };
            this.showEditStockModal = true;
        },

        saveStockEdit() {
            if (!this.editStockForm.id) return;
            const newTargetStock = Number(this.editStockForm.stock) || 0;

            const currentItem = this.xntReport.find(i => String(i.id) === String(this.editStockForm.id));
            if (!currentItem) return;

            const totalImportNeeded = newTargetStock - currentItem.initialStock + currentItem.exportStock;
            const diffImport = totalImportNeeded - currentItem.importStock;

            const refPath = this.editStockForm.isNVL ? 'inventoryNVL/' : 'menu/';
            this.tenantRef(refPath + this.editStockForm.id).update({ stock: newTargetStock });

            if (diffImport !== 0) {
                this.tenantRef('inventoryHistory').push({
                    type: 'NHAP',
                    targetWarehouse: this.editStockForm.isNVL ? 'Kho Nguyên Vật Liệu' : 'Kho Sản Phẩm (Thực đơn)',
                    supplier: 'Điều chỉnh hệ thống',
                    note: 'Phiếu tự động cân đối Tồn đầu kỳ / Điều chỉnh tồn kho',
                    paymentMethod: 'Tiền mặt',
                    totalAmount: 0,
                    items: [{
                        id: this.editStockForm.id,
                        name: this.editStockForm.name,
                        qty: Math.abs(diffImport),
                        unit: currentItem.unit || 'ly'
                    }],
                    timestamp: new Date().toISOString()
                });
            }

            alert(`Đã điều chỉnh thành công tồn kho cho "${this.editStockForm.name}"! Số liệu Tồn đầu và Tồn cuối đã được cân đối.`);
            this.showEditStockModal = false;
        },

        openPayDebtModal(sup) {
            const debt = sup.currentDebt || 0;
            if (debt <= 0) {
                alert(`Nhà cung cấp "${sup.name}" hiện không có công nợ cần thanh toán!`);
                return;
            }

            this.payDebtForm = {
                supplierId: sup.id,
                supplierName: sup.name,
                maxDebt: debt,
                amount: debt,
                paymentMethod: 'Tiền mặt',
                note: `Thanh toán trả công nợ nhà cung cấp ${sup.name}`
            };
            this.showPayDebtModal = true;
        },

        confirmPaySupplierDebt() {
            const amount = Number(this.payDebtForm.amount) || 0;
            if (amount <= 0) {
                alert('Vui lòng nhập số tiền thanh toán hợp lệ (> 0)!');
                return;
            }

            if (amount > this.payDebtForm.maxDebt) {
                if (!confirm(`Số tiền thanh toán (${amount.toLocaleString()}đ) lớn hơn số nợ hiện tại (${this.payDebtForm.maxDebt.toLocaleString()}đ). Bạn có chắc chắn muốn tiếp tục?`)) {
                    return;
                }
            }

            this.tenantRef('cashFlow').push({
                type: 'CHI',
                category: 'Mua nguyên vật liệu ngoài',
                amount: amount,
                recipient: this.payDebtForm.supplierName,
                note: this.payDebtForm.note.trim() || `Thanh toán trả công nợ nhà cung cấp ${this.payDebtForm.supplierName}`,
                paymentMethod: this.payDebtForm.paymentMethod || 'Tiền mặt',
                created_by: this.currentUser ? this.currentUser.name : 'Quản lý',
                timestamp: new Date().toISOString()
            });

            alert(`Đã thanh toán thành công ${amount.toLocaleString()}đ cho nhà cung cấp ${this.payDebtForm.supplierName}! Phiếu chi đã được ghi vào sổ quỹ.`);
            this.showPayDebtModal = false;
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

            let payload = {
                type: this.cashFlowForm.type,
                category: this.cashFlowForm.category,
                amount: Number(this.cashFlowForm.amount),
                recipient: this.cashFlowForm.recipient.trim() || '---',
                note: this.cashFlowForm.note.trim() || '',
                paymentMethod: this.cashFlowForm.paymentMethod || 'Tiền mặt',
                created_by: this.currentUser ? this.currentUser.name : 'Thu ngân',
                timestamp: this.isEditingCashFlow ? this.cashFlowForm.timestamp : new Date().toISOString()
            };

            if (this.isEditingCashFlow) {
                this.tenantRef('cashFlow/' + this.cashFlowForm.id).update(payload);
            } else {
                this.tenantRef('cashFlow').push(payload);
            }

            alert(`Đã lưu phiếu ${payload.type === 'CHI' ? 'chi' : 'thu'} thành công!`);
            this.showCashFlowModal = false;
        },

        openPrizeModal() {
            this.isEditingPrize = false;
            this.prizeForm = { id: null, name: '', image: '', type: 'discount', value: 10, chance: 20, isActive: true };
            this.showPrizeModal = true;
        },

        openEditPrizeModal(p) {
            this.isEditingPrize = true;
            this.prizeForm = {
                id: p.id,
                name: p.name || '',
                image: p.image || '',
                type: p.type || 'discount',
                value: p.value || 0,
                chance: p.chance || 10,
                isActive: p.isActive !== false
            };
            this.showPrizeModal = true;
        },

        savePrize() {
            if (!this.prizeForm.name.trim()) { alert('Vui lòng nhập tên phần thưởng!'); return; }

            const payload = {
                name: this.prizeForm.name.trim(),
                image: (this.prizeForm.image || '').trim(),
                type: this.prizeForm.type,
                value: Number(this.prizeForm.value) || 0,
                chance: Number(this.prizeForm.chance) || 10,
                isActive: this.prizeForm.isActive
            };

            if (this.isEditingPrize) {
                this.tenantRef('miniGamePrizes/' + this.prizeForm.id).update(payload);
            } else {
                this.tenantRef('miniGamePrizes').push(payload);
            }

            alert('Đã lưu cấu hình phần thưởng thành công!');
            this.showPrizeModal = false;
        },

        deletePrize(id) {
            if (confirm('Bạn có chắc muốn xóa phần thưởng này?')) {
                this.tenantRef('miniGamePrizes/' + id).remove();
            }
        },

        // ================= XỬ LÝ VOUCHER ĐÁNH GIÁ GOOGLE MAPS =================
        get pendingMapsVouchers() {
            return (this.mapsVouchersList || []).filter(v => v.status === 'pending');
        },

        get approvedMapsVouchers() {
            return (this.mapsVouchersList || []).filter(v => v.status === 'approved' && !v.isUsed);
        },

        approveMapsVoucher(item) {
            const codeKey = item.code || item.id;
            const type = item.discountType || this.storeSettings.mapsDefaultDiscountType || 'percent';
            const value = Number(item.discountValue || item.discountPercent || this.storeSettings.mapsDefaultDiscountValue || 10);
            const label = type === 'percent'
                ? `Giảm ${value}% (Đánh giá Google Maps)`
                : `Giảm ${value.toLocaleString()}đ (Đánh giá Google Maps)`;

            this.tenantRef('vouchers/' + codeKey).update({
                status: 'approved',
                code: codeKey,
                discountType: type,
                discountValue: value,
                discountPercent: type === 'percent' ? value : 0,
                prizeName: label,
                isUsed: false,
                approvedBy: this.currentUser ? this.currentUser.name : 'Thu ngân',
                approvedAt: Date.now(),
                updatedAt: Date.now()
            });

            const teleMsg = `⭐ <b>ĐÃ DUYỆT VOUCHER ĐÁNH GIÁ MAPS</b>\n👤 Khách: <b>${item.customerName || item.reviewerName || 'Khách lẻ'}</b>\n🎟️ Mã Voucher: <b>${codeKey}</b>\n🎁 Ưu đãi: <b>${label}</b>\n✅ Người duyệt: ${this.currentUser ? this.currentUser.name : 'Thu ngân'}`;
            this.sendTelegramMessage(teleMsg);

            this.mapsVoucherTab = 'approved';
            alert(`Đã xác nhận mở khóa mã voucher: ${codeKey}\nƯu đãi: ${label}`);
        },

        createDirectMapsVoucher() {
            const type = this.mapsApproveForm.discountType || 'percent';
            const value = Number(this.mapsApproveForm.discountValue) || 10;
            const randomPart = Math.random().toString(36).substring(2, 6).toUpperCase();
            const generatedCode = 'NEXA10-' + randomPart;
            const now = new Date();
            const createdAtText = now.toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }) + ' ' + now.toLocaleDateString('vi-VN');
            const label = type === 'percent'
                ? `Giảm ${value}% (Đánh giá Google Maps)`
                : `Giảm ${value.toLocaleString()}đ (Đánh giá Google Maps)`;

            this.tenantRef('vouchers/' + generatedCode).set({
                code: generatedCode,
                source: 'Google Maps (Tại quầy)',
                reviewerName: 'Khách xác nhận tại quầy',
                status: 'approved',
                discountType: type,
                discountValue: value,
                discountPercent: type === 'percent' ? value : 0,
                prizeName: label,
                isUsed: false,
                approvedBy: this.currentUser ? this.currentUser.name : 'Thu ngân',
                createdAt: now.getTime(),
                createdAtText: createdAtText,
                approvedAt: now.getTime()
            });

            if (this.showPaymentModal) {
                this.giftVoucherCode = generatedCode;
                this.applyGiftVoucher();
                this.showMapsVoucherModal = false;
            } else {
                this.mapsVoucherTab = 'approved';
                alert(`Đã tạo thành công mã Voucher: ${generatedCode}`);
            }
        },

        rejectMapsVoucher(item) {
            const codeKey = item.code || item.id;
            if (confirm('Từ chối yêu cầu nhận voucher đánh giá Maps này?')) {
                this.tenantRef('vouchers/' + codeKey).update({
                    status: 'rejected',
                    rejectedBy: this.currentUser ? this.currentUser.name : 'Thu ngân',
                    rejectedAt: Date.now(),
                    updatedAt: Date.now()
                });
            }
        },

        deleteMapsVoucher(item) {
            const codeKey = item.code || item.id;
            if (confirm(`Xóa mã voucher "${codeKey}" khỏi hệ thống?`)) {
                this.tenantRef('vouchers/' + codeKey).remove();
            }
        },

        clearAllApprovedMapsVouchers() {
            const list = this.approvedMapsVouchers;
            if (list.length === 0) return;
            if (confirm(`Xóa toàn bộ ${list.length} mã voucher đã cấp chưa sử dụng?`)) {
                list.forEach(v => {
                    this.tenantRef('vouchers/' + (v.code || v.id)).remove();
                });
            }
        },

        applyGiftVoucher() {
            const code = (this.giftVoucherCode || '').trim().toUpperCase();
            if (!code) {
                alert('Vui lòng nhập mã voucher / mã quà tặng!');
                return;
            }

            this.tenantRef('vouchers/' + code).once('value', snap => {
                const vObj = snap.val();
                if (vObj) {
                    if (vObj.status === 'pending') {
                        alert('Mã voucher này đang chờ quầy xác nhận duyệt! Vui lòng bấm Duyệt trong danh sách Voucher Maps trước.');
                        return;
                    }
                    if (vObj.status === 'rejected') {
                        alert('Mã voucher này đã bị từ chối!');
                        return;
                    }
                    if (vObj.status === 'used' || vObj.isUsed) {
                        alert('Mã voucher đánh giá Maps này đã được sử dụng trước đó!');
                        return;
                    }

                    const type = vObj.discountType === 'amount' ? 'voucher' : 'discount';
                    const val = Number(vObj.discountValue !== undefined ? vObj.discountValue : (vObj.discountPercent || 10));

                    this.appliedVoucherInfo = {
                        source: 'maps',
                        key: code,
                        code: code,
                        name: vObj.prizeName || (type === 'discount' ? `Voucher Maps -${val}%` : `Voucher Maps -${val.toLocaleString()}đ`),
                        type: type,
                        value: val
                    };

                    if (type === 'discount') {
                        this.discountType = 'percent';
                        this.discountPercent = val;
                    } else {
                        this.discountType = 'amount';
                        this.discountAmount = val;
                    }

                    alert(`Đã áp dụng thành công: ${this.appliedVoucherInfo.name}!`);
                    this.giftVoucherCode = '';
                    return;
                }

                this.tenantRef('wonGifts').orderByChild('code').equalTo(code).once('value', giftSnap => {
                    const data = giftSnap.val();
                    if (!data) {
                        alert('Mã voucher không tồn tại, chưa được duyệt hoặc đã hết hạn!');
                        return;
                    }

                    const voucherKey = Object.keys(data)[0];
                    const voucherData = data[voucherKey];

                    if (voucherData.isUsed) {
                        alert('Mã quà tặng này đã được sử dụng trước đó!');
                        return;
                    }

                    this.tenantRef('miniGamePrizes').once('value', prizeSnap => {
                        const prizes = prizeSnap.val();
                        let matchedPrize = null;
                        if (prizes) {
                            const prizeList = Object.values(prizes);
                            matchedPrize = prizeList.find(p => p.name === voucherData.prizeName);
                        }

                        this.appliedVoucherInfo = {
                            source: 'minigame',
                            key: voucherKey,
                            code: code,
                            name: voucherData.prizeName,
                            type: matchedPrize ? matchedPrize.type : 'discount',
                            value: matchedPrize ? matchedPrize.value : 0
                        };

                        if (this.appliedVoucherInfo.type === 'discount') {
                            this.discountType = 'percent';
                            this.discountPercent = this.appliedVoucherInfo.value;
                        } else if (this.appliedVoucherInfo.type === 'voucher') {
                            this.discountType = 'amount';
                            this.discountAmount = this.appliedVoucherInfo.value;
                        }

                        alert(`Đã áp dụng thành công mã quà tặng: ${voucherData.prizeName}!`);
                        this.giftVoucherCode = '';
                    });
                });
            });
        },

        removeGiftVoucher() {
            this.appliedVoucherInfo = null;
            this.discountPercent = 0;
            this.discountAmount = 0;
        },

        getGiftQrUrl(orderId) {
            const currentUrl = window.location.href.split('?')[0].split('#')[0];
            const basePath = currentUrl.substring(0, currentUrl.lastIndexOf('/'));

            const token = 'GIFT_' + Date.now() + '_' + Math.random().toString(36).substring(2, 7);

            this.tenantRef('giftSessions/' + token).set({
                orderId: orderId,
                used: false,
                createdAt: new Date().toISOString()
            });

            return `${basePath}/quatang.html?tenant=${encodeURIComponent(this.getTenantId())}&token=${token}`;
        },

        playDynamicMiniGame() {
            const activePrizes = this.miniGamePrizes.filter(p => p.isActive);
            if (activePrizes.length === 0) {
                alert('Chương trình mini game hiện chưa có phần thưởng nào đang hoạt động!');
                return;
            }

            const totalChance = activePrizes.reduce((sum, p) => sum + Number(p.chance || 0), 0);
            let randomNum = Math.random() * totalChance;
            let accumulated = 0;
            let selected = activePrizes[0];

            for (let p of activePrizes) {
                accumulated += Number(p.chance || 0);
                if (randomNum <= accumulated) {
                    selected = p;
                    break;
                }
            }

            alert(`🎉 Chúc mừng quý khách đã trúng phần quà: ${selected.name}!`);
        },

        deleteCashFlow(id) {
            if (confirm('Xóa phiếu này?')) {
                const flow = this.cashFlowList.find(c => c.id === id);
                const flowInfo = flow ? `${flow.type} - ${flow.category} - ${Number(flow.amount || 0).toLocaleString()}đ` : id;

                this.tenantRef('cashFlow/' + id).remove();
                this.logActivity('XÓA THU CHI', `Xóa phiếu sổ quỹ: (${flowInfo})`);
            }
        }
    };
}