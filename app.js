// --- SUPABASE CLIENT SETUP (With Secure Session Storage) ---
const db = window.mySupabase || window.supabase.createClient(
    "https://cxrywicgftlvgchbpipm.supabase.co",
    "sb_publishable_0xKtEhrkPUGMIVZB4cSBhg_zirrliuz",
    {
        auth: {
            storage: window.sessionStorage, // Close karne par session automatically expire hoga
            autoRefreshToken: true,
            persistSession: true
        }
    }
);
window.mySupabase = db;

// --- LOGIN-FIRST PAGE LOAD HANDLER (Fixed & Secured) ---
window.onload = async function () {
    // 1. Sabse pehle compulsory Login Screen dikhayenge
    showLoginScreen();

    // 2. Check karenge ki kya user ne isi browser tab me active login kiya hua hai
    const isUserLoggedIn = sessionStorage.getItem('argos_is_authenticated') === 'true';

    if (!isUserLoggedIn) {
        // Agar active login nahi hai (fresh open/new window), toh LOGIN SCREEN par hi rukenge
        sessionStorage.removeItem('argos_logged_user');
        sessionStorage.removeItem('argos_is_authenticated');
        showLoginScreen();
        return;
    }

    // 3. Agar isi tab me page refresh (F5) kiya gaya hai, tabhi dashboard resume hoga
    try {
        const { data: { session } } = await db.auth.getSession();
        if (session && session.user) {
            sessionStorage.setItem('argos_logged_user', session.user.email);
            showDashboardApp();
            await refreshAllData();
        } else {
            sessionStorage.removeItem('argos_logged_user');
            sessionStorage.removeItem('argos_is_authenticated');
            showLoginScreen();
        }
    } catch (err) {
        console.error("Session verification error:", err);
        sessionStorage.removeItem('argos_logged_user');
        sessionStorage.removeItem('argos_is_authenticated');
        showLoginScreen();
    }
};

// --- PART 1: Initialization, State & Navigation ---

let assets = [];
let employees = [];

let assignmentHistory = JSON.parse(localStorage.getItem('argos_history')) || [];
let serviceLogs = JSON.parse(localStorage.getItem('argos_service_logs')) || [];
let assetRequests = JSON.parse(localStorage.getItem('argos_requests')) || [];

if (!localStorage.getItem('argos_admin_pass')) localStorage.setItem('argos_admin_pass', 'admin123');
if (!localStorage.getItem('argos_access_emails')) localStorage.setItem('argos_access_emails', JSON.stringify(['admin@argoswatch.com', 'manager@argoswatch.com']));

let adminPassword = localStorage.getItem('argos_admin_pass') || 'admin123';
let accessEmails = JSON.parse(localStorage.getItem('argos_access_emails')) || ['admin@argoswatch.com', 'manager@argoswatch.com'];

// Supabase se Live Assets Fetch karne ka function
async function fetchAssetsFromSupabase() {
    try {
        const { data, error } = await db.from('assets').select('*');
        if (error) {
            console.error("Supabase error fetching assets:", error);
            return;
        }

        assets = (data || []).map(item => {
            let rawStatus = item.status ? item.status.toString().trim().toLowerCase() : 'in stock';
            let formattedStatus = 'In Stock';

            if (rawStatus === 'assigned') {
                formattedStatus = 'Assigned';
            } else if (rawStatus === 'repair' || rawStatus === 'under repair') {
                formattedStatus = 'Under Repair';
            } else if (rawStatus === 'damaged' || rawStatus === 'damaged (office)') {
                formattedStatus = 'Damaged (Office)';
            } else if (rawStatus === 'scrapped') {
                formattedStatus = 'Scrapped';
            } else if (rawStatus === 'stock' || rawStatus === 'in stock') {
                formattedStatus = 'In Stock';
            }

            return {
                serial: item.serial_tag || item.serial || '',
                category: item.category || '',
                model: item.model_number || item.model || '',
                processor: item.processor || '',
                generation: item.generation || '',
                status: formattedStatus,
                assignedTo: item.assigned_to || item.assignedTo || '',
                vendor: item.vendor || '',
                cost: item.cost || 0,
                date: item.date || '',
                warrantyDate: item.warranty_date || item.warrantyDate || '',
                invoiceNo: item.invoice_no || item.invoiceNo || '',
                ram: item.ram || '',
                graphics: item.graphics || '',
                maintenanceLogs: item.maintenance_logs || []
            };
        });
        console.log("Assets loaded:", assets);
    } catch (err) {
        console.error("Execution error:", err);
    }
}  

// Employees fetch function
async function fetchEmployeesFromSupabase() {
    try {
        const { data, error } = await db.from('employees').select('*');
        if (error) {
            console.error("Supabase error fetching employees:", error);
            return;
        }
        employees = (data || []).map(emp => ({
            id: emp.id || emp.emp_id || '',
            name: emp.name || '',
            email: emp.email || '',
            dept: emp.dept || emp.department || '',
            assigned: emp.assigned || []
        }));
        console.log("Supabase employees loaded:", employees);
    } catch (err) {
        console.error("Employees fetch error:", err);
    }
}

// Supabase se Requests fetch karne ka function
async function fetchRequestsFromSupabase() {
    try {
        const { data, error } = await db.from('asset_requests').select('*');
        if (error) {
            console.error("Supabase error fetching requests:", error);
            return;
        }
        assetRequests = (data || []).map(r => ({
            id: r.id,
            date: r.date || new Date(r.created_at).toLocaleDateString(),
            empId: r.emp_id || r.empId,
            empName: r.emp_name || r.empName,
            details: r.details,
            status: r.status || 'Pending'
        }));
        console.log("Supabase asset requests loaded:", assetRequests);
    } catch (err) {
        console.error("Requests fetch error:", err);
    }
}

let auditLogs = [];

// Supabase se Audit Logs fetch karne ka safe function
async function fetchAuditLogsFromSupabase() {
    try {
        const supabaseInstance = typeof db !== 'undefined' ? db : (typeof supabaseClient !== 'undefined' ? supabaseClient : null);
        if (!supabaseInstance) return;

        const { data, error } = await supabaseInstance.from('audit_logs').select('*');
        if (error) {
            console.error("Supabase error fetching audit logs:", error);
            return;
        }
        auditLogs = data || [];
        console.log("Supabase audit logs loaded:", auditLogs);
    } catch (err) {
        console.error("Audit logs fetch error:", err);
    }
}

// --- SECURE LOGIN HANDLER ---
async function handleCombinedLogin(e) {
    if (e) e.preventDefault();
    const emailInput = document.getElementById('login-email-input');
    const passInput = document.getElementById('login-pass-input');

    const enteredEmail = emailInput ? emailInput.value.trim() : '';
    const enteredPass = passInput ? passInput.value.trim() : '';

    if (!enteredEmail || !enteredPass) {
        alert("Please enter both email and password!");
        return;
    }

    const { data, error } = await db.auth.signInWithPassword({
        email: enteredEmail,
        password: enteredPass
    });

    if (error) {
        alert("Login Failed: " + error.message);
        if (passInput) passInput.value = '';
        return;
    }

    // Set authenticated state in session
    sessionStorage.setItem('argos_is_authenticated', 'true');
    if (data && data.user) {
        sessionStorage.setItem('argos_logged_user', data.user.email);
    }

    showDashboardApp();
}

function showLoginScreen() {
    const overlay = document.getElementById('login-overlay');
    const sidebar = document.getElementById('app-sidebar');
    const mainContent = document.getElementById('app-main-content');
    if (overlay) overlay.style.display = 'flex';
    if (sidebar) sidebar.style.display = 'none';
    if (mainContent) mainContent.style.display = 'none';
    const passInput = document.getElementById('login-pass-input');
    if (passInput) passInput.value = '';
}

async function logoutSystem() {
    try {
        if (typeof db !== 'undefined' && db.auth) {
            await db.auth.signOut();
        }
    } catch (err) {
        console.error("Logout error:", err);
    }
    sessionStorage.removeItem('argos_logged_user');
    sessionStorage.removeItem('argos_is_authenticated');
    showLoginScreen();
}  

function showDashboardApp() {
    const overlay = document.getElementById('login-overlay');
    const sidebar = document.getElementById('app-sidebar');
    const mainContent = document.getElementById('app-main-content');
    if (overlay) overlay.style.display = 'none';
    if (sidebar) sidebar.style.display = 'flex';
    if (mainContent) mainContent.style.display = 'flex';

    const loggedUser = sessionStorage.getItem('argos_logged_user') || 'Manager';
    const userDisplay = document.getElementById('logged-user-display');
    if (userDisplay) userDisplay.innerText = 'User: ' + loggedUser;

    const lastTab = localStorage.getItem('argos_last_tab') || 'dashboard';
    switchTab(lastTab);
    refreshAllData();
}

function switchTab(tabId, element) {
    localStorage.setItem('argos_last_tab', tabId);
    if (tabId === 'settings') {
        if (typeof renderAccessEmailsList === 'function') {
            renderAccessEmailsList();
        }
    }

    // 1. Saare tab contents se 'active' hatayein aur display none karein
    document.querySelectorAll('.tab-content').forEach(el => {
        el.classList.remove('active');
        el.style.display = 'none';
    });

    // 2. Sidebar items ki active state synchronize karein
    document.querySelectorAll('.sidebar ul li').forEach(el => {
        el.classList.remove('active');
        const onclickAttr = el.getAttribute('onclick') || '';
        if ((element && element === el) || onclickAttr.includes(`'${tabId}'`) || onclickAttr.includes(`"${tabId}"`)) {
            el.classList.add('active');
        }
    });

    // 3. Exact ID match (Dono formats: 'tab-assign' ya direct 'assign')
    let targetTab = document.getElementById('tab-' + tabId);
    if (!targetTab) {
        targetTab = document.getElementById(tabId);
    }

    // 4. Fallback: Agar phir bhi na mile toh data-attribute ya class se dhoondhein
    if (!targetTab) {
        targetTab = document.querySelector(`[data-tab="${tabId}"], .tab-${tabId}`);
    }

    if (targetTab) {
        targetTab.classList.add('active');
        targetTab.style.display = 'block';
    } else {
        console.warn('Warning: Target tab content not found for id:', tabId);
    }
}

// --- PART 2: Dashboard, Charts, Breakdowns & Audit Logs ---

function showDashboardStatModal(type) {
    if (type === 'total') { switchTab('assets'); filterAssetsTable(); }
    else if (type === 'assigned') { switchTab('assets'); document.getElementById('asset-filter-status').value = 'Assigned'; filterAssetsTable(); }
    else if (type === 'stock') { switchTab('assets'); document.getElementById('asset-filter-status').value = 'In Stock'; filterAssetsTable(); }
    else if (type === 'repair') { switchTab('assets'); document.getElementById('asset-filter-status').value = 'Under Repair'; filterAssetsTable(); }
    else if (type === 'damaged-office') { switchTab('assets'); document.getElementById('asset-filter-status').value = 'Damaged (In Office)'; filterAssetsTable(); }
    else if (type === 'scrapped') { switchTab('assets'); document.getElementById('asset-filter-status').value = 'Scrapped'; filterAssetsTable(); }
    else if (type === 'employees') { switchTab('employees'); renderEmployeesTable(''); }
}  

let categoryChartInstance = null;
let statusChartInstance = null;

function renderDashboardChartsAndValuation() {
    let totalVal = assets.reduce((sum, a) => sum + (Number(a.cost) || 0), 0);
    const valEl = document.getElementById('stat-valuation');
    if (valEl) valEl.innerText = '₹' + totalVal.toLocaleString('en-IN');

    let cats = {};
    assets.forEach(a => { let c = a.category || 'Other'; cats[c] = (cats[c] || 0) + 1; });

    let assignedCount = assets.filter(a => a.status === 'Assigned').length;
    let stockCount = assets.filter(a => a.status === 'In Stock').length;
    let repairCount = assets.filter(a => a.status === 'Under Repair').length;
    let damagedOfficeCount = assets.filter(a => a.status === 'Damaged (In Office)' || a.status === 'Damaged').length;
    let scrappedCount = assets.filter(a => a.status === 'Scrapped').length;

    const repairEl = document.getElementById('stat-repair');
    if (repairEl) repairEl.innerText = repairCount;
    const damagedEl = document.getElementById('stat-damaged-office');
    if (damagedEl) damagedEl.innerText = damagedOfficeCount;
    const scrappedEl = document.getElementById('stat-scrapped');
    if (scrappedEl) scrappedEl.innerText = scrappedCount;

    const palette = ['#4F46E5', '#0F172A', '#1D4ED8', '#64748B', '#334155', '#0D9488', '#D97706'];

    const ctxCat = document.getElementById('categoryChart');
    if (ctxCat && typeof Chart !== 'undefined') {
        if (categoryChartInstance) categoryChartInstance.destroy();
        categoryChartInstance = new Chart(ctxCat, {
            type: 'doughnut',
            data: { labels: Object.keys(cats), datasets: [{ data: Object.values(cats), backgroundColor: palette, borderWidth: 2, borderColor: '#FFFFFF' }] },
            options: { responsive: true, maintainAspectRatio: false }
        });
    }

    const ctxStatus = document.getElementById('statusChart');
    if (ctxStatus && typeof Chart !== 'undefined') {
        if (statusChartInstance) statusChartInstance.destroy();
        statusChartInstance = new Chart(ctxStatus, {
            type: 'bar',
            data: { labels: ['Assigned', 'In Stock', 'Repair', 'Damaged', 'Scrapped'], datasets: [{ label: 'Count', data: [assignedCount, stockCount, repairCount, damagedOfficeCount, scrappedCount], backgroundColor: ['#4F46E5', '#0F172A', '#D97706', '#991B1B', '#334155'], borderRadius: 6 }] },
            options: { responsive: true, maintainAspectRatio: false, scales: { y: { beginAtZero: true, ticks: { stepSize: 1 } } } }
        });
    }
    renderRequestsBadge();
    renderBreakdownTable();
}

function renderRequestsBadge() {
    const badge = document.getElementById('req-badge');
    if (!badge) return;
    const pending = assetRequests.filter(r => r.status === 'Pending').length;
    if (pending > 0) { badge.style.display = 'inline-block'; badge.innerText = pending; } else { badge.style.display = 'none'; }
}

function renderBreakdownTable() {
    const tbody = document.getElementById('dashboard-breakdown-tbody');
    if (!tbody) return;

    let uniqueCategories = [...new Set(assets.map(a => a.category || 'Other'))];
    let html = '';

    uniqueCategories.forEach(cat => {
        const catAssets = assets.filter(a => (a.category || 'Other') === cat);
        const catTotal = catAssets.length;
        const catAssigned = catAssets.filter(a => a.status === 'Assigned').length;
        const catStock = catAssets.filter(a => a.status === 'In Stock').length;
        const catRepair = catAssets.filter(a => a.status === 'Under Repair' || a.status === 'Scrapped' || a.status.includes('Damaged')).length;

        html += '<tr style="cursor:pointer;" onclick="openDashboardPopup(\'Category: ' + cat + '\', \'' + cat + '\', \'category\')">' +
                    '<td><strong>' + cat + '</strong></td>' +
                    '<td><span class="badge badge-assigned" style="cursor:pointer;">' + catTotal + ' Total</span></td>' +
                    '<td>' + catAssigned + ' Assigned</td>' +
                    '<td>' + catStock + ' In Stock</td>' +
                    '<td>' + catRepair + ' Repair/Scrapped</td>' +
                '</tr>';
    });
    tbody.innerHTML = html || '<tr><td colspan="5" style="text-align:center;">No breakdown available.</td></tr>';
}

function renderDashboardBreakdowns() {
    const deptList = document.getElementById('department-breakdown-list');
    if (deptList) {
        deptList.innerHTML = '';
        let deptMap = {};
        assets.forEach(a => {
            if (a.status === 'Assigned' && a.assignedTo) {
                let emp = employees.find(e => e.id === a.assignedTo);
                let dept = emp ? emp.dept : 'Unassigned';
                if (!deptMap[dept]) deptMap[dept] = [];
                deptMap[dept].push(a);
            }
        });

        if (Object.keys(deptMap).length === 0) {
            deptList.innerHTML = '<p style="color:var(--text-muted); font-size:13px;">No assets assigned.</p>';
        } else {
            for (let dept in deptMap) {
                let count = deptMap[dept].length;
                let div = document.createElement('div');
                div.style.cssText = "display:flex; justify-content:space-between; align-items:center; font-size:13px; padding:8px 0; border-bottom:1px solid var(--border-color); cursor:pointer;";
                div.innerHTML = '<span style="font-weight:500;">' + dept + '</span><span class="badge badge-assigned">' + count + ' Asset(s) (Click to view)</span>';
                div.onclick = function() { openDashboardPopup('Department: ' + dept, dept, 'department'); };
                deptList.appendChild(div);
            }
        }
    }

    const recentLogsBody = document.getElementById('dashboard-recent-logs');
    if (recentLogsBody) {
        recentLogsBody.innerHTML = '';
        if (assignmentHistory.length === 0) {
            recentLogsBody.innerHTML = '<tr><td colspan="3" style="text-align:center; color:var(--text-muted);">No activity recorded.</td></tr>';
        } else {
            assignmentHistory.slice().reverse().slice(0, 5).forEach(h => {
                let tr = document.createElement('tr');
                tr.innerHTML = '<td><small>' + h.date + '</small></td><td><strong>' + h.type + '</strong></td><td>' + h.details + '</td>';
                recentLogsBody.appendChild(tr);
            });
        }
    }
}

function openDashboardPopup(title, filterKey, type) {
    const titleEl = document.getElementById('dashboard-popup-title');
    const contentEl = document.getElementById('dashboard-popup-content');
    if (!titleEl || !contentEl) return;

    titleEl.innerText = title;
    let matchedAssets = [];

    if (type === 'category') {
        matchedAssets = assets.filter(a => (a.category || 'Other') === filterKey);
    } else if (type === 'department') {
        matchedAssets = assets.filter(a => {
            if (a.status !== 'Assigned' || !a.assignedTo) return false;
            let emp = employees.find(e => e.id === a.assignedTo);
            let dept = emp ? emp.dept : 'Unassigned';
            return dept === filterKey;
        });
    }

    if (matchedAssets.length === 0) {
        contentEl.innerHTML = '<p style="color:var(--text-muted);">No assets found for this selection.</p>';
    } else {
        let html = '<table class="table" style="margin-top:0;"><thead><tr><th>Serial</th><th>Category</th><th>Model</th><th>Status</th><th>Holder / Info</th></tr></thead><tbody>';
        matchedAssets.forEach(a => {
            let emp = a.assignedTo ? employees.find(e => e.id === a.assignedTo) : null;
            let holderText = emp ? emp.name + ' (' + emp.id + ')' : (a.status || 'In Stock');
            html += '<tr><td><span onclick="openAssetHistory(\'' + a.serial + '\')" style="color: #4F46E5; font-weight: 600; cursor: pointer; text-decoration: underline;">' + a.serial + '</span></td><td>' + a.category + '</td><td>' + (a.model || 'N/A') + '</td><td>' + a.status + '</td><td>' + holderText + '</td></tr>';
        });
        html += '</tbody></table>';
        contentEl.innerHTML = html;
    }
    document.getElementById('dashboardPopupModal').style.display = 'flex';
}
function closeDashboardPopupModal() { document.getElementById('dashboardPopupModal').style.display = 'none'; }

function renderAuditLogs() {
    const tbody = document.getElementById('audit-logs-body');
    const query = document.getElementById('audit-search-input') ? document.getElementById('audit-search-input').value.toLowerCase() : '';
    const selectedCategory = document.getElementById('audit-category-filter') ? document.getElementById('audit-category-filter').value : '';

    if (!tbody) return;
    tbody.innerHTML = '';
    let filteredLogs = auditLogs.filter(log => {
        let textMatch = (log.timestamp && log.timestamp.toLowerCase().includes(query)) ||
                        (log.date && log.date.toLowerCase().includes(query)) ||
                        (log.action && log.action.toLowerCase().includes(query)) ||
                        (log.details && log.details.toLowerCase().includes(query));

        let categoryMatch = true;
        if (selectedCategory) {
            let assetFound = assets.find(a => log.details && log.details.includes(a.serial));
            categoryMatch = assetFound && assetFound.category === selectedCategory;
        }

        return textMatch && categoryMatch;
    });

    if (filteredLogs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">No audit logs found.</td></tr>';
        return;
    }

    filteredLogs.slice().reverse().forEach(log => {
        let logDate = log.timestamp || log.date || '';
        let logAction = log.action || log.type || '';
        let logDetails = log.details || '';

        let tr = document.createElement('tr');
        tr.innerHTML = '<td><small>' + logDate + '</small></td><td><strong>' + logAction + '</strong></td><td>' + logDetails + '</td>';
        tbody.appendChild(tr);
    });
} 

// --- PART 3: Inventory, Filters & Details ---

function filterAssetsTable() {
    const query = document.getElementById('asset-search-input') ? document.getElementById('asset-search-input').value.toLowerCase() : '';
    const catFilter = document.getElementById('asset-filter-category') ? document.getElementById('asset-filter-category').value : '';
    const statFilter = document.getElementById('asset-filter-status') ? document.getElementById('asset-filter-status').value : '';

    const filtered = assets.filter(a => {
        const matchesQuery = (a.serial && a.serial.toLowerCase().includes(query)) || (a.category && a.category.toLowerCase().includes(query)) || (a.vendor && a.vendor.toLowerCase().includes(query)) || (a.model && a.model.toLowerCase().includes(query));
        const matchesCat = !catFilter || a.category === catFilter;
        const matchesStat = !statFilter || a.status === statFilter;
        return matchesQuery && matchesCat && matchesStat;
    });

    const tbody = document.getElementById('assets-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (filtered.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No matching assets found.</td></tr>';
        return;
    }

    filtered.forEach(a => {
        let badgeClass = 'badge-stock';
        if (a.status === 'Assigned') badgeClass = 'badge-assigned';
        else if (a.status.includes('Damaged')) badgeClass = 'badge-alert';
        else if (a.status === 'Scrapped') badgeClass = 'badge-scrapped';

        let tr = document.createElement('tr');
        tr.style.cursor = 'pointer';
        tr.innerHTML = '<td><span onclick="openAssetHistory(\'' + a.serial + '\')" style="color: #4F46E5; font-weight: 600; cursor: pointer; text-decoration: underline;">' + a.serial + '</span><br><small style="color:var(--text-muted);">' + (a.model || '') + '</small></td>' +
                       '<td>' + a.category + '</td>' +
                       '<td>Purchased: ' + a.date + '</td>' +
                       '<td>' + (a.vendor || 'N/A') + ' (' + '₹' + (a.cost || 0) + ')</td>' +
                       '<td><span class="badge ' + badgeClass + '">' + a.status + '</span></td>' +
                       '<td>' +
                           '<button class="btn" style="background:#0284C7; color:#FFF; padding:5px 10px; font-size:11px; margin-right:6px;" onclick="event.stopPropagation(); openMaintenanceModal(\'' + a.serial + '\')">Repair Log</button>' +
                           '<!-- Chhota Square Delete Icon Button -->' +
                           '<button type="button" title="Delete Asset" style="width: 28px; height: 28px; border-radius: 6px; background: #FEF2F2; color: #EF4444; border: 1px solid #FECACA; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; vertical-align: middle; padding: 0; transition: all 0.2s;" onmouseover="this.style.background=\'#FEE2E2\'" onmouseout="this.style.background=\'#FEF2F2\'" onclick="event.stopPropagation(); deleteAsset(\'' + a.serial + '\')">' +
                               '<i class="ri-delete-bin-line" style="font-size: 14px;"></i>' +
                           '</button>' +
                       '</td>';
        tr.onclick = function() { openAssetDetailModal(a.serial); };
        tbody.appendChild(tr);
    });
}

function openAssetDetailModal(serial) {
    const a = assets.find(item => item.serial === serial);
    if (!a) return;
    const titleEl = document.getElementById('asset-detail-title');
    const contentEl = document.getElementById('asset-detail-content');
    if (!titleEl || !contentEl) return;

    titleEl.innerText = "Asset Details: " + a.serial;
    let emp = a.assignedTo ? employees.find(e => e.id === a.assignedTo) : null;
    let assignedInfo = emp ? emp.name + ' (ID: ' + emp.id + ', Dept: ' + emp.dept + ')' : 'Not Assigned / In Stock';

    const rows = [
        ['Serial Number', a.serial || 'N/A'],
        ['Category', a.category || 'N/A'],
        ['Model', a.model || 'N/A'],
        ['RAM', a.ram || 'N/A'],
        ['Processor', a.processor || 'N/A'],
        ['Graphics Card', a.graphics || 'N/A'],
        ['Status', a.status || 'N/A'],
        ['Current Holder', assignedInfo],
        ['Purchase Date', a.date || 'N/A'],
        ['Vendor', a.vendor || 'N/A'],
        ['Cost', '₹' + (a.cost || 0)],
        ['Invoice Number', a.invoiceNo || 'N/A']
    ];

    contentEl.innerHTML = `
        <div class="argos-asset-table-wrap">
            <table class="argos-asset-table">
                <tbody>
                    ${rows.map(([label, value]) => `
                        <tr>
                            <th>${label}</th>
                            <td>${value}</td>
                        </tr>
                    `).join('')}
                </tbody>
            </table>
        </div>
    `;

    document.getElementById('assetDetailModal').style.display = 'flex';
}
function closeAssetDetailModal() { document.getElementById('assetDetailModal').style.display = 'none'; }

let html5QrCode = null;
function startQrScanner() {
    const readerEl = document.getElementById('reader');
    if (!readerEl) return;
    readerEl.innerHTML = '';

    if (typeof Html5Qrcode !== 'undefined') {
        html5QrCode = new Html5Qrcode("reader");
        html5QrCode.start(
            { facingMode: "environment" },
            { fps: 10, qrbox: { width: 250, height: 250 } },
            (decodedText) => {
                handleScannedCode(decodedText);
                stopQrScanner();
            },
            (errorMessage) => {}
        ).catch(err => {
            console.error(err);
            alert("Camera access error or permission denied!");
        });
    } else {
        alert("QR Scanner library not loaded properly!");
    }
}

function stopQrScanner() {
    if (html5QrCode) {
        html5QrCode.stop().then(() => {
            html5QrCode.clear();
            html5QrCode = null;
        }).catch(() => { html5QrCode = null; });
    }
}

function handleScannedCode(serial) {
    const resultBox = document.getElementById('scan-result-box');
    const infoP = document.getElementById('scanned-asset-info');
    if (resultBox) resultBox.style.display = 'block';
    const asset = assets.find(a => a.serial.toLowerCase() === serial.toLowerCase());
    if (asset && infoP) {
        let assignedEmp = employees.find(e => e.id === asset.assignedTo);
        infoP.innerHTML = '<strong>Serial:</strong> ' + asset.serial + '<br><strong>Category:</strong> ' + asset.category + '<br><strong>Status:</strong> ' + asset.status + '<br><strong>Assigned To:</strong> ' + (assignedEmp ? assignedEmp.name + ' (' + assignedEmp.dept + ')' : 'None');
    } else if (infoP) {
        infoP.innerHTML = '<span style="color:red;">Asset with serial "' + serial + '" not found!</span>';
    }
}

// --- PART 4: Employees, QR, Challan & Workflows ---

function renderEmployeesTable(searchQuery = '') {
    const tbody = document.getElementById('employees-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    const filtered = employees.filter(e => (e.id && e.id.toLowerCase().includes(searchQuery.toLowerCase())) || (e.name && e.name.toLowerCase().includes(searchQuery.toLowerCase())));
    if (filtered.length === 0) { tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No employees found.</td></tr>'; return; }

    filtered.forEach(e => {
        let assignedDetails = e.assigned && e.assigned.length > 0 ? e.assigned.join(', ') : 'None';
        let tr = document.createElement('tr');
        tr.style.cursor = 'pointer';
        tr.innerHTML = '<td><strong>' + e.id + '</strong></td>' +
                       '<td>' + e.name + '<br><small style="color:var(--text-muted);">' + (e.email || '') + '</small></td>' +
                       '<td>' + (e.dept || 'N/A') + '</td>' +
                       '<td>' + assignedDetails + '</td>' +
                       '<td><button type="button" class="btn" style="padding:4px 8px; font-size:11px; margin-right:4px;" onclick="event.stopPropagation(); openEmployeeQR(\'' + e.id + '\')">QR Code</button><button type="button" class="btn" style="background:#0D9488; color:#FFF; padding:4px 8px; font-size:11px;" onclick="event.stopPropagation(); openEmployeeChallanModal(\'' + e.id + '\')">Challan</button></td>' +
                       '<td>' +
                           '<!-- Chhota Square Delete Icon Button -->' +
                           '<button type="button" title="Delete Employee" style="width: 28px; height: 28px; border-radius: 6px; background: #FEF2F2; color: #EF4444; border: 1px solid #FECACA; display: inline-flex; align-items: center; justify-content: center; cursor: pointer; vertical-align: middle; padding: 0; transition: all 0.2s;" onmouseover="this.style.background=\'#FEE2E2\'" onmouseout="this.style.background=\'#FEF2F2\'" onclick="event.stopPropagation(); deleteEmployee(\'' + e.id + '\')">' +
                               '<i class="ri-delete-bin-line" style="font-size: 14px;"></i>' +
                           '</button>' +
                       '</td>';
        tr.onclick = function() { openEmployeeDetailModal(e.id); };
        tbody.appendChild(tr);
    });
}

function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getAssignedAssetRowsHtml(assignedSerials) {
    const serialList = Array.isArray(assignedSerials) ? assignedSerials : [];

    if (serialList.length === 0) {
        return `
            <tr>
                <td colspan="4" class="argos-emp-empty">None currently assigned</td>
            </tr>
        `;
    }

    return serialList.map(serial => {
        const assetObj = Array.isArray(assets)
            ? assets.find(item => item && item.serial === serial)
            : null;

        const serialNo = serial || 'N/A';
        const category = assetObj && assetObj.category ? assetObj.category : 'Hardware';
        const model = assetObj && assetObj.model ? assetObj.model : 'N/A';
        const status = assetObj && assetObj.status ? assetObj.status : 'Assigned';

        return `
            <tr>
                <td><strong>${escapeHtml(serialNo)}</strong></td>
                <td>${escapeHtml(category)}</td>
                <td>${escapeHtml(model)}</td>
                <td><span class="argos-emp-badge">${escapeHtml(status)}</span></td>
            </tr>
        `;
    }).join('');
}

function getEmployeeHistoryHtml(employeeName) {
    const historyList = Array.isArray(assignmentHistory)
        ? assignmentHistory.filter(entry =>
            entry &&
            entry.details &&
            employeeName &&
            String(entry.details).toLowerCase().includes(String(employeeName).toLowerCase())
        )
        : [];

    if (historyList.length === 0) {
        return `<div class="argos-emp-empty-box">No past activity logs recorded for this employee.</div>`;
    }

    const itemsHtml = historyList
        .slice()
        .reverse()
        .map(entry => {
            const logDate = entry.date || 'N/A';
            const logType = entry.type || 'Update';
            const logDetails = entry.details || '';
            return `
                <li>
                    <strong>[${escapeHtml(logDate)}]</strong> ${escapeHtml(logType)}: ${escapeHtml(logDetails)}
                </li>
            `;
        })
        .join('');

    return `<ul class="argos-emp-history-list">${itemsHtml}</ul>`;
}

function openEmployeeDetailModal(empId) {
    if (!Array.isArray(employees)) return;

    const emp = employees.find(e => e && e.id === empId);
    if (!emp) return;

    const titleEl = document.getElementById('emp-detail-title');
    const contentEl = document.getElementById('emp-detail-content');
    const modalEl = document.getElementById('employeeDetailModal');

    if (!titleEl || !contentEl || !modalEl) return;

    const empName = emp.name || 'N/A';
    const empCode = emp.id || 'N/A';
    const empDept = emp.dept || 'N/A';
    const empEmail = emp.email || 'N/A';
    const assignedCount = Array.isArray(emp.assigned) ? emp.assigned.length : 0;

    titleEl.innerText = `Employee Profile: ${empName} (${empCode})`;

    const profileRows = [
        ['Name', empName],
        ['Employee ID', empCode],
        ['Department', empDept],
        ['Email', empEmail]
    ];

    const profileRowsHtml = profileRows
        .map(([label, value]) => `
            <tr>
                <th>${escapeHtml(label)}</th>
                <td>${escapeHtml(value)}</td>
            </tr>
        `)
        .join('');

    const assignedRowsHtml = getAssignedAssetRowsHtml(emp.assigned);
    const historyHtml = getEmployeeHistoryHtml(empName);

    contentEl.innerHTML = `
        <div class="argos-emp-section">
            <div class="argos-emp-section-title">Employee Details</div>
            <div class="argos-asset-table-wrap">
                <table class="argos-asset-table">
                    <tbody>
                        ${profileRowsHtml}
                    </tbody>
                </table>
            </div>
        </div>

        <div class="argos-emp-section">
            <div class="argos-emp-section-title">Currently Assigned Assets (${assignedCount})</div>
            <div class="argos-asset-table-wrap">
                <table class="argos-emp-subtable">
                    <thead>
                        <tr>
                            <th>Serial No.</th>
                            <th>Category</th>
                            <th>Model</th>
                            <th>Status</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${assignedRowsHtml}
                    </tbody>
                </table>
            </div>
        </div>

        <div class="argos-emp-section" style="margin-bottom: 0;">
            <div class="argos-emp-section-title">Assignment &amp; Transfer History</div>
            ${historyHtml}
        </div>
    `;

    modalEl.style.display = 'flex';
}

function closeEmployeeDetailModal() {
    const modalEl = document.getElementById('employeeDetailModal');
    if (modalEl) {
        modalEl.style.display = 'none';
    }
}


function openEmployeeQR(empId) {
    const emp = employees.find(e => e.id === empId);
    if (!emp) return;
    document.getElementById('employee-qr-title').innerText = "QR Code: " + emp.name + " (" + emp.id + ")";
    let qrText = "Employee ID: " + emp.id + "\nName: " + emp.name + "\nDepartment: " + (emp.dept || 'N/A');
    let qrApiUrl = "https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=" + encodeURIComponent(qrText);
    document.getElementById('employee-qr-display-area').innerHTML = '<div style="text-align: center; padding: 10px;"><img src="' + qrApiUrl + '" alt="QR Code" style="display: block; margin: 0 auto;"/></div>';
    document.getElementById('employeeQRModal').style.display = 'flex';
}
function closeEmployeeQRModal() { document.getElementById('employeeQRModal').style.display = 'none'; }

function escapeHandoverHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function escapeHandoverHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}



  function openEmployeeChallanModal(empId) {
    const emp = Array.isArray(employees) ? employees.find(e => e && e.id === empId) : null;
    if (!emp) return;

    window.activeHandoverEmpId = emp.id;

    const modal = document.getElementById('employeeChallanModal') || document.getElementById('printModal');
    const titleEl = document.getElementById('employee-challan-title');
    const bodyEl = document.getElementById('employee-challan-body') || document.getElementById('print-modal-body');

    const empName = emp.name || 'N/A';
    const empCode = emp.id || 'N/A';
    const empDept = emp.dept || emp.department || 'N/A';
    const empEmail = emp.email || 'N/A';
    const docDate = new Date().toLocaleDateString('en-GB');

    if (titleEl) {
        titleEl.innerText = `IT Asset Handover Document — ${empName} (${empCode})`;
    }

    const assignedSerials = Array.isArray(emp.assigned) ? emp.assigned : [];
    let totalCost = 0;

    const assetRowsHtml = assignedSerials.length > 0
        ? assignedSerials.map((serial, index) => {
            const ast = Array.isArray(assets)
                ? assets.find(a => a && (a.serial === serial || a.serial_tag === serial || a.serialTag === serial))
                : null;

            const numericCost = ast && ast.cost !== undefined && ast.cost !== null
                ? Number(String(ast.cost).replace(/[^0-9.]/g, ''))
                : 0;
            if (!Number.isNaN(numericCost) && numericCost > 0) {
                totalCost += numericCost;
            }

            const serialNo = serial || 'N/A';
            const category = ast && ast.category ? ast.category : 'Hardware';
            const model = ast && (ast.model || ast.model_number || ast.modelNumber || ast.name)
                ? (ast.model || ast.model_number || ast.modelNumber || ast.name)
                : 'N/A';
            const vendor = ast && ast.vendor ? ast.vendor : 'N/A';
            const costText = numericCost > 0
                ? `₹${numericCost.toLocaleString('en-IN')}`
                : (ast && ast.cost ? `₹${ast.cost}` : 'N/A');

            return `
                <tr>
                    <td style="white-space: nowrap;">${index + 1}</td>
                    <td style="white-space: nowrap;"><strong>${escapeHandoverHtml(serialNo)}</strong></td>
                    <td>${escapeHandoverHtml(category)}</td>
                    <td>${escapeHandoverHtml(model)}</td>
                    <td>${escapeHandoverHtml(vendor)}</td>
                    <td style="white-space: nowrap; text-align: right;">${escapeHandoverHtml(costText)}</td>
                </tr>
            `;
        }).join('')
        : `
            <tr>
                <td colspan="6" style="text-align: center; color: #64748B; padding: 14px;">No IT assets currently assigned.</td>
            </tr>
        `;

    const totalRowHtml = assignedSerials.length > 0
        ? `
            <tr>
                <td colspan="5" style="text-align: right; font-weight: 600; background: #F8FAFC;">Total Estimated Cost</td>
                <td style="white-space: nowrap; text-align: right; font-weight: 700; background: #F8FAFC;">₹${totalCost.toLocaleString('en-IN')}</td>
            </tr>
        `
        : '';

    if (bodyEl) {
        bodyEl.innerHTML = `
            <div class="handover-doc-box">
                <div class="handover-doc-header" style="justify-content: flex-end; padding-bottom: 10px; margin-bottom: 14px;">
                    <div style="display: flex; gap: 20px; align-items: center; font-size: 12px; color: #1E293B;">
                        <div><strong>Date:</strong> ${escapeHandoverHtml(docDate)}</div>
                        <div><strong>Total Assets:</strong> ${assignedSerials.length}</div>
                    </div>
                </div>

                <div class="handover-meta-grid">
                    <div><strong>Employee Name:</strong> ${escapeHandoverHtml(empName)}</div>
                    <div><strong>Employee ID:</strong> ${escapeHandoverHtml(empCode)}</div>
                    <div><strong>Department:</strong> ${escapeHandoverHtml(empDept)}</div>
                    <div><strong>Email:</strong> ${escapeHandoverHtml(empEmail)}</div>
                </div>

                <div style="overflow-x: auto;">
                    <table class="handover-table">
                        <thead>
                            <tr>
                                <th>#</th>
                                <th>Serial / Tag</th>
                                <th>Category</th>
                                <th>Model</th>
                                <th>Vendor</th>
                                <th style="text-align: right;">Cost</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${assetRowsHtml}
                            ${totalRowHtml}
                        </tbody>
                    </table>
                </div>

                <div class="handover-policy-box">
                    <h5 class="handover-policy-title">IT Asset Custody &amp; Accountability Policy</h5>
                    <ul class="handover-policy-list">
                        <li><strong>Primary Responsibility &amp; Care:</strong> Sole custody and safe handling of all assigned IT assets rest with the employee, who must handle and maintain them with due care throughout the assignment period.</li>
                        <li><strong>Damage or Loss Liability:</strong> Any physical damage, misuse, or loss of an assigned asset shall be the direct responsibility of the employee to whom the asset is issued.</li>
                        <li><strong>Salary Deduction Clause:</strong> In the event an assigned asset is damaged or lost due to negligence or mishandling, a recovery amount equal to <strong>50% of the asset value</strong> may be deducted from the employee&rsquo;s salary in accordance with company policy.</li>
                    </ul>
                </div>

                <div class="handover-sign-grid">
                    <div class="handover-sign-line">Employee Signature &amp; Date (Acknowledging Terms)</div>
                    <div class="handover-sign-line">IT Support / Issued By Signature &amp; Date</div>
                </div>
            </div>
        `;
    }

    if (modal) {
        modal.style.display = 'flex';
    }
}

function sendChallanEmail(empId) {
    const targetId = String(empId ?? "").trim().toLowerCase();
    const emp = Array.isArray(employees)
        ? employees.find(e => String(e?.id ?? "").trim().toLowerCase() === targetId)
        : null;

    if (!emp || !emp.email) {
        alert("Employee email not found!");
        return;
    }

    const empName = String(emp.name || "").trim();
    const empNameLower = empName.toLowerCase();
    const empIdClean = String(emp.id || "").trim().toLowerCase();
    const empAssignedSerials = Array.isArray(emp.assigned)
        ? emp.assigned.map(s => String(s).trim().toLowerCase())
        : [];

    let assignedList = [];
    if (typeof assets !== "undefined" && Array.isArray(assets) && assets.length > 0) {
        assignedList = assets.filter(a => {
            const serialVal = String(a?.serial_tag ?? a?.serialTag ?? a?.serial ?? "").trim().toLowerCase();
            const assignedVal = String(
                a?.assigned_to ?? a?.assignedTo ?? a?.employee_id ?? a?.emp_id ?? ""
            ).trim().toLowerCase();

            return (
                (empAssignedSerials.length > 0 && serialVal && empAssignedSerials.includes(serialVal)) ||
                (empIdClean && assignedVal === empIdClean) ||
                (empNameLower && assignedVal === empNameLower)
            );
        });
    }

    const todayStr = new Date().toLocaleDateString("en-GB");
    const deptName = emp.dept || emp.department || "N/A";

    const assetLines = assignedList.length > 0
        ? assignedList.map((a, index) => {
            const serial = a?.serial_tag ?? a?.serialTag ?? a?.serial ?? "N/A";
            const model = a?.model_number ?? a?.modelNumber ?? a?.model ?? a?.name ?? "N/A";
            const category = a?.category ?? "N/A";
            const vendor = a?.vendor ?? "N/A";
            const cost = a?.cost ? `₹${a.cost}` : "N/A";
            return `${index + 1}. ${model} | Serial/Tag: ${serial} | Category: ${category} | Vendor: ${vendor} | Cost: ${cost}`;
        }).join("\n")
        : "No assets currently assigned.";

    const subject = encodeURIComponent(`IT Asset Handover Document (${emp.id}) - Argos Watch`);
    const bodyText = [
        `Dear ${emp.name},`,
        ``,
        `Here is your ARGOS WATCH - IT ASSET HANDOVER DOCUMENT summary:`,
        ``,
        `Date: ${todayStr}`,
        `Employee Name: ${emp.name}`,
        `Employee ID: ${emp.id}`,
        `Department: ${deptName}`,
        `Email: ${emp.email}`,
        ``,
        `Assigned IT Assets:`,
        `${assetLines}`,
        ``,
        `Regards,`,
        `IT Team - Argos Watch`
    ].join("\n");

    const encodedBody = encodeURIComponent(bodyText);
    const mailtoUrl = `mailto:${encodeURIComponent(emp.email)}?subject=${subject}&body=${encodedBody}`;

    const mailLink = document.createElement("a");
    mailLink.href = mailtoUrl;
    mailLink.style.display = "none";
    document.body.appendChild(mailLink);
    mailLink.click();
    document.body.removeChild(mailLink);
}

async function assignAsset(e) {
    if (e) e.preventDefault();
    const rawVal = document.getElementById('modal-assign-search').value.trim();
    const serial = rawVal.includes(' - ') ? rawVal.split(' - ')[0].trim() : rawVal;
    const empRaw = document.getElementById('modal-assign-emp-search').value.trim();
    let empId = empRaw.includes('(ID: ') ? empRaw.split('(ID: ')[1].split(')')[0].trim() : empRaw;

    const asset = assets.find(a => a.serial.toLowerCase() === serial.toLowerCase());
    const emp = employees.find(em => em.id.toLowerCase() === empId.toLowerCase());
    if (!asset || asset.status !== 'In Stock') { alert("Invalid or unavailable asset!"); return; }
    if (!emp) { alert("Invalid employee ID!"); return; }

    asset.status = 'Assigned';
    asset.assignedTo = emp.id;
    if (!emp.assigned.includes(asset.serial)) emp.assigned.push(asset.serial);

    await db.from('assets').update({ status: 'Assigned', assigned_to: emp.id }).eq('serial_tag', asset.serial);
    await db.from('employees').update({ assigned: emp.assigned }).eq('id', emp.id);

    const logDetails = 'Asset ' + asset.serial + ' assigned to ' + emp.name;
    const newLog = { timestamp: new Date().toLocaleString(), action: 'Asset Assigned', details: logDetails, user: sessionStorage.getItem('argos_logged_user') || 'Admin' };
    auditLogs.push(newLog);
    await db.from('audit_logs').insert([newLog]);

    if (typeof currentProcessingRequestId !== 'undefined' && currentProcessingRequestId !== null) {
        const reqToUpdate = assetRequests.find(r => r.id === currentProcessingRequestId || assetRequests.indexOf(r) === currentProcessingRequestId);
        if (reqToUpdate) {
            reqToUpdate.status = 'Fulfilled';
            if (reqToUpdate.id && typeof db !== 'undefined') {
                await db.from('asset_requests').update({ status: 'Fulfilled' }).eq('id', reqToUpdate.id);
            }
        }
        currentProcessingRequestId = null;
        renderRequestsBadge();
    }

    saveData();
    refreshAllData();
    alert("Asset successfully assigned!");
}

async function transferAsset(e) {
    if (e) e.preventDefault();

    const selectedSerial = document.getElementById('select-assigned-asset-dropdown')?.value || '';
    const newEmpId = document.getElementById('selected-new-emp-id')?.value || '';
    const reason = document.getElementById('transfer-reason')?.value.trim() || 'No reason provided';

    if (!selectedSerial) {
        showCenterAlert("Please select an asset to transfer!");
        return;
    }
    if (!newEmpId) {
        showCenterAlert("Please select a valid New Employee from the dropdown list!");
        return;
    }

    const asset = assets.find(a => (a.serial || a.assetId || a.asset_id || a.id) === selectedSerial);
    const newEmp = employees.find(em => (em.id || em.empId) === newEmpId);

    if (!asset || !newEmp) {
        showCenterAlert("Invalid selection! Please select employee and asset properly.");
        return;
    }

    const oldEmp = employees.find(em => (em.id || em.empId) === asset.assignedTo);
    if (oldEmp && (oldEmp.id || oldEmp.empId) === (newEmp.id || newEmp.empId)) {
        showCenterAlert("Asset is already assigned to this employee!");
        return;
    }

    const oldEmpName = oldEmp ? `${oldEmp.name} (${oldEmp.id})` : 'Unassigned / Stock';

    if (oldEmp) {
        oldEmp.assigned = (oldEmp.assigned || []).filter(s => s !== asset.serial);
        await db.from('employees').update({ assigned: oldEmp.assigned }).eq('id', oldEmp.id);
    }

    if (!newEmp.assigned) newEmp.assigned = [];
    if (!newEmp.assigned.includes(asset.serial)) {
        newEmp.assigned.push(asset.serial);
        await db.from('employees').update({ assigned: newEmp.assigned }).eq('id', newEmp.id);
    }

    asset.status = 'Assigned';
    asset.assignedTo = newEmp.id;
    await db.from('assets').update({ status: 'Assigned', assigned_to: newEmp.id }).eq('serial_tag', asset.serial);

    const logDetails = `Asset ${asset.serial} transferred from ${oldEmpName} to ${newEmp.name} (${newEmp.id}) | Reason: ${reason}`;
    const newLog = {
        timestamp: new Date().toLocaleString(),
        action: 'Asset Transferred',
        details: logDetails,
        user: sessionStorage.getItem('argos_logged_user') || 'Admin'
    };
    auditLogs.push(newLog);
    await db.from('audit_logs').insert([newLog]);

    saveData();
    refreshAllData();

    document.getElementById('search-old-employee').value = '';
    document.getElementById('selected-old-emp-id').value = '';
    document.getElementById('transfer-old-emp').value = '';
    document.getElementById('select-assigned-asset-dropdown').innerHTML = '<option value="">First select an old employee...</option>';
    document.getElementById('transfer-new-emp-select').value = '';
    document.getElementById('selected-new-emp-id').value = '';
    document.getElementById('transfer-reason').value = '';

    showCenterAlert("Asset successfully transferred!");
}

function populateStockDatalist() {
    const list = document.getElementById('stock-assets-datalist');
    if (!list) return;
    list.innerHTML = '';
    assets.filter(a => a.status === 'In Stock').forEach(a => {
        let opt = document.createElement('option');
        opt.value = a.serial + ' - ' + a.category + ' (' + (a.vendor || 'N/A') + ')';
        list.appendChild(opt);
    });
}

function populateEmployeeDatalist() {
    const list = document.getElementById('assign-employees-datalist');
    if (!list) return;
    list.innerHTML = '';
    employees.forEach(emp => {
        let opt = document.createElement('option');
        opt.value = emp.name + ' (ID: ' + emp.id + ') - ' + emp.dept;
        list.appendChild(opt);
    });
}

function openSelectAssetPopup() {
    const listDiv = document.getElementById('popup-asset-list');
    if (!listDiv) return;
    listDiv.innerHTML = '';

    assets.filter(a => a.status === 'In Stock').forEach(a => {
        let item = document.createElement('div');
        item.style.cssText = "padding: 8px 12px; background: #F8FAFC; border: 1px solid var(--border-color); border-radius: 6px; cursor: pointer; margin-bottom: 5px;";
        const serialNum = a.serial_tag || a.serial || '';
        item.innerHTML = '<strong>' + serialNum + '</strong> (' + (a.category || '') + ')';

        item.onclick = function() {
            const targetInput = document.getElementById('modal-assign-search') || document.querySelector('input[placeholder*="asset"]');
            if (targetInput) {
                targetInput.value = serialNum;
                targetInput.dispatchEvent(new Event('input', { bubbles: true }));
            }
            closeSelectAssetPopup();
        };
        listDiv.appendChild(item);
    });
    document.getElementById('selectAssetModal').style.display = 'flex';
}

function closeSelectAssetPopup() {
    document.getElementById('selectAssetModal').style.display = 'none';
}

function openSelectEmployeePopup() {
    const listDiv = document.getElementById('popup-employee-list');
    if (!listDiv) return;
    listDiv.innerHTML = '';

    if (employees.length > 0) {
        employees.forEach(emp => {
            let item = document.createElement('div');
            item.style.cssText = "padding: 10px 14px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px; cursor: pointer; margin-bottom: 6px; font-size: 14px;";
            item.innerHTML = '<strong>' + emp.name + '</strong> (ID: ' + emp.id + ')';

            item.onclick = function() {
                const transferInput = document.getElementById('transfer-emp-select');
                const assignInput = document.getElementById('modal-assign-emp-search');
                const selectedText = emp.name + ' (ID: ' + emp.id + ')';

                if (transferInput && document.getElementById('tab-transfer') && document.getElementById('tab-transfer').style.display !== 'none') {
                    transferInput.value = selectedText;
                } else if (assignInput) {
                    assignInput.value = selectedText;
                }
                closeSelectEmployeePopup();
            };
            listDiv.appendChild(item);
        });
    } else {
        listDiv.innerHTML = '<div style="padding: 10px; color: #64748B;">No employees found.</div>';
    }

    const modal = document.getElementById('selectEmployeeModal');
    if (modal) modal.style.display = 'flex';
}

function closeSelectEmployeePopup() {
    const modal = document.getElementById('selectEmployeeModal');
    if (modal) modal.style.display = 'none';
} 

function renderRequestsTable() {
    const tbody = document.getElementById('requests-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    if (!assetRequests || assetRequests.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">No requests pending.</td></tr>';
        return;
    }

    assetRequests.slice().reverse().forEach((r, idx) => {
        let statusBadge = r.status === 'Pending' ? '<span class="badge badge-alert">Pending</span>' : '<span class="badge badge-stock">Fulfilled</span>';
        let actionBtn = r.status === 'Pending' ? '<button class="btn" style="background:#0D9488; padding:4px 10px; font-size:11px;" onclick="fulfillRequest(' + idx + ')">Approve</button>' : 'Done';

        tbody.innerHTML += '<tr><td><small>' + (r.date || '') + '</small></td><td><strong>' + (r.empName || r.emp_name || '') + '</strong></td><td>' + (r.details || '') + '</td><td>' + statusBadge + '</td><td>' + actionBtn + '</td></tr>';
    });
}

let currentProcessingRequestId = null;

async function fulfillRequest(index) {
    const actualIdx = assetRequests.length - 1 - index;
    const req = assetRequests[actualIdx];

    if (!req) return;

    currentProcessingRequestId = req.id || actualIdx;
    switchTab('assign');

    setTimeout(() => {
        const empInput = document.getElementById('modal-assign-emp-search');
        const reasonInput = document.getElementById('modal-assign-reason');

        if (empInput && req.empName) {
            const matchedEmp = employees.find(e => e.id === req.empId || e.name.toLowerCase() === req.empName.toLowerCase());
            if (matchedEmp) {
                empInput.value = matchedEmp.name + ' (ID: ' + matchedEmp.id + ') - ' + matchedEmp.dept;
            } else {
                empInput.value = req.empName + (req.empId ? ' (ID: ' + req.empId + ')' : '');
            }
        }

        if (reasonInput) {
            let detailsText = req.details ? req.details.toUpperCase() : 'APPROVED';
            reasonInput.value = detailsText + ' - APPROVED';
        }
    }, 100);

    alert("Request selected! Please select stock asset and click 'Assign Asset' to complete the approval.");
}

// --- PART 5: Services, Reports, Settings & Backup ---

function getSixMonthDueDate(serviceDateStr) {
    const baseDate = new Date(serviceDateStr);
    if (isNaN(baseDate.getTime())) return 'N/A';
    const nextDue = new Date(baseDate.getFullYear(), baseDate.getMonth() + 6, baseDate.getDate());
    return nextDue.toISOString().split('T')[0];
}

function getSixMonthHealthBadge(serviceDateStr) {
    const baseDate = new Date(serviceDateStr);
    if (isNaN(baseDate.getTime())) {
        return '<span class="badge badge-stock">6M Cycle</span>';
    }
    const nextDue = new Date(baseDate.getFullYear(), baseDate.getMonth() + 6, baseDate.getDate());
    const now = new Date();
    const daysLeft = Math.ceil((nextDue - now) / (1000 * 60 * 60 * 24));

    if (daysLeft < 0) {
        return '<span class="badge badge-alert">6M Overdue</span>';
    }
    if (daysLeft <= 15) {
        return '<span class="badge badge-warning">6M Due Soon</span>';
    }
    return '<span class="badge badge-stock">Up to Date (6M)</span>';
}

function renderServiceTable() {
    const tbody = document.getElementById('service-table-body');
    if (!tbody) return;
    tbody.innerHTML = '';
    if (serviceLogs.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:var(--text-muted);">No service logs recorded.</td></tr>';
        return;
    }
    serviceLogs.slice().reverse().forEach(s => {
        const nextDue = getSixMonthDueDate(s.date);
        const healthBadge = getSixMonthHealthBadge(s.date);
        tbody.innerHTML += '<tr>' +
            '<td><strong>' + s.serial + '</strong></td>' +
            '<td>' + s.date + ' <br><small style="color:var(--text-muted);">Next (6M): ' + nextDue + '</small></td>' +
            '<td>' + s.tech + '</td>' +
            '<td>' + s.tasks + '</td>' +
            '<td>' + healthBadge + '</td>' +
        '</tr>';
    });
}

function downloadServiceReportPDF() {
    if (typeof window.jspdf === 'undefined') { alert("jsPDF library not loaded!"); return; }
    const { jsPDF } = window.jspdf;
    const doc = new jsPDF();
    doc.text("Argos Watch - PC Maintenance Service Report (6-Month Cycle)", 14, 20);
    let y = 30;
    serviceLogs.forEach(s => {
        const nextDue = getSixMonthDueDate(s.date);
        doc.text(s.serial + " - " + s.date + " (Next 6M: " + nextDue + ") - " + s.tech, 14, y);
        y += 8;
    });
    doc.save("Argos_Service_Report.pdf");
}



async function changeAdminPassword(e) {
  if (e) e.preventDefault();

  const currPassInput = document.getElementById("set-curr-pass");
  const newPassInput = document.getElementById("set-new-pass");

  const curr = currPassInput?.value.trim() || "";
  const nuevo = newPassInput?.value.trim() || "";

  if (!curr || !nuevo) {
    alert("Please enter both Current Password and New Password.");
    return;
  }

  if (nuevo.length < 6) {
    alert("New password must be at least 6 characters long.");
    return;
  }

  try {
    const { data: { session }, error: sessionError } = await db.auth.getSession();
    if (sessionError || !session || !session.user?.email) {
      alert("Active login session not found. Please log in again.");
      return;
    }

    const { error: signInError } = await db.auth.signInWithPassword({
      email: session.user.email,
      password: curr
    });

    if (signInError) {
      alert("Current password incorrect!");
      return;
    }

    const { error: updateError } = await db.auth.updateUser({
      password: nuevo
    });

    if (updateError) {
      console.error("Password update error:", updateError);
      alert("Failed to update password: " + updateError.message);
      return;
    }

    if (typeof adminPassword !== "undefined") {
      adminPassword = nuevo;
    }
    localStorage.setItem("argos_admin_pass", nuevo);

    const newLog = {
      timestamp: new Date().toLocaleString(),
      action: "Password Updated",
      details: `Password updated for ${session.user.email}`
    };

    if (typeof auditLogs !== "undefined" && Array.isArray(auditLogs)) {
      auditLogs.unshift(newLog);
    }

    await db.from("audit_logs").insert([newLog]);
    if (currPassInput) currPassInput.value = "";
    if (newPassInput) newPassInput.value = "";
    alert("Password updated!");
  } catch (err) {
    console.error("Unexpected error updating password:", err);
    alert("Something went wrong while updating password.");
  }
}  

async function addAccessEmail(e) {
  if (e) e.preventDefault();

  const emailInput = document.getElementById("new-access-email");
  const email = emailInput?.value.trim().toLowerCase() || "";

  if (!email) {
    alert("Please enter an email address.");
    return;
  }

  if (typeof accessEmails !== "undefined" && Array.isArray(accessEmails) && accessEmails.includes(email)) {
    alert("Email already exists!");
    return;
  }

  try {
    const { error } = await db
      .from("access_emails")
      .insert([{ email }]);

    if (error) {
      if (error.code === "23505") {
        alert("Email already exists!");
      } else {
        console.error("Error adding access email:", error);
        alert("Failed to add email: " + error.message);
      }
      return;
    }

    if (typeof accessEmails !== "undefined" && Array.isArray(accessEmails)) {
      accessEmails.push(email);
      localStorage.setItem("argos_access_emails", JSON.stringify(accessEmails));
    }

    if (emailInput) emailInput.value = "";
    renderAccessEmailsList();
    alert("Email added!");
  } catch (err) {
    console.error("Unexpected error adding access email:", err);
    alert("Something went wrong while adding email.");
  }
}

function renderAccessEmailsList() {
  const container = document.getElementById("access-emails-list");
  if (!container) return;
  container.innerHTML = "";

  if (typeof accessEmails === "undefined" || !Array.isArray(accessEmails)) return;

  accessEmails.forEach((em) => {
    container.innerHTML += `
      <div style="display: flex; justify-content: space-between; align-items: center; padding: 8px 12px; background: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 6px;">
        <span>${em}</span>
        <button type="button" onclick="removeAccessEmail('${em}')" style="background: #dc3545; color: #fff; border: none; padding: 4px 10px; border-radius: 4px; cursor: pointer;">Remove</button>
      </div>
    `;
  });
}

async function removeAccessEmail(emailToRemove) {
  if (!confirm(`Are you sure you want to remove ${emailToRemove} from the list?`)) return;

  try {
    const { error } = await db
      .from("access_emails")
      .delete()
      .eq("email", emailToRemove);

    if (error) {
      console.error("Error removing access email:", error);
      alert("Failed to remove email: " + error.message);
      return;
    }

    if (typeof accessEmails !== "undefined" && Array.isArray(accessEmails)) {
      accessEmails = accessEmails.filter((item) => item !== emailToRemove);
      localStorage.setItem("argos_access_emails", JSON.stringify(accessEmails));
    }

    renderAccessEmailsList();
    alert(`${emailToRemove} successfully removed!`);
  } catch (err) {
    console.error("Unexpected error removing access email:", err);
    alert("Something went wrong while removing email.");
  }
}

function downloadCompleteBackup() {
  try {
    const backupData = {
      assets: typeof assets !== "undefined" ? assets : [],
      employees: typeof employees !== "undefined" ? employees : [],
      assignmentHistory: typeof assignmentHistory !== "undefined" ? assignmentHistory : [],
      serviceLogs: typeof serviceLogs !== "undefined" ? serviceLogs : [],
      assetRequests: typeof assetRequests !== "undefined" ? assetRequests : [],
      auditLogs: typeof auditLogs !== "undefined" ? auditLogs : [],
      accessEmails: typeof accessEmails !== "undefined" ? accessEmails : [],
      exportedAt: new Date().toLocaleString()
    };

    const jsonStr = JSON.stringify(backupData, null, 2);
    const blob = new Blob([jsonStr], { type: "application/json;charset=utf-8;" });
    const url = URL.createObjectURL(blob);

    const downloadAnchor = document.createElement("a");
    downloadAnchor.href = url;
    downloadAnchor.setAttribute(
      "download",
      `Argos_IT_Asset_Backup_${new Date().toISOString().slice(0, 10)}.json`
    );
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    document.body.removeChild(downloadAnchor);
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error("Backup download failed:", err);
    alert("Failed to download JSON backup: " + err.message);
  }
}

function downloadSystemBackup() {
  downloadCompleteBackup();
}

function saveData() {
    localStorage.setItem('argos_assets', JSON.stringify(assets));
    localStorage.setItem('argos_employees', JSON.stringify(employees));
    localStorage.setItem('argos_history', JSON.stringify(assignmentHistory));
    localStorage.setItem('argos_service_logs', JSON.stringify(serviceLogs));
    localStorage.setItem('argos_requests', JSON.stringify(assetRequests));
    localStorage.setItem('argos_access_emails', JSON.stringify(accessEmails));
}

// --- PART 6: Asset Modal, Auto Serial & Supabase Insert ---

function openAssetModal() {
    document.getElementById('assetModal').style.display = 'flex';
    generateAutoSerial();
    toggleAssetSpecFields();
}
function closeAssetModal() { document.getElementById('assetModal').style.display = 'none'; }

function checkNewCategory(selectEl) {
    if (selectEl.value === 'OTHER_NEW') {
        let newCat = prompt("Enter new asset category name:");
        if (newCat && newCat.trim() !== '') {
            let formattedCat = newCat.trim();
            let opt = document.createElement('option');
            opt.value = formattedCat;
            opt.innerText = formattedCat;
            selectEl.insertBefore(opt, selectEl.lastElementChild);
            selectEl.value = formattedCat;
        } else {
            selectEl.value = 'Laptop';
        }
    }
    generateAutoSerial();
    toggleAssetSpecFields();
}

function generateAutoSerial() {
    const categorySelect = document.getElementById('modal-asset-category');
    const serialInput = document.getElementById('modal-asset-serial');
    if (!categorySelect || !serialInput) return;

    const category = categorySelect.value;
    if (!category || category === 'OTHER_NEW') {
        serialInput.value = '';
        return;
    }

    const compCode = 'ARG';
    const clean = String(category).trim().toLowerCase();
    const catMap = {
        'laptop': 'LAP', 'monitor': 'MON', 'pc': 'PC', 'pc (cpu)': 'PC',
        'cpu': 'PC', 'desktop pc': 'PC', 'desktop': 'PC', 'keyboard': 'KEY',
        'mouse': 'MSE', 'headphone': 'HDP', 'hdmi cable': 'HDMI', 'hdmi': 'HDMI',
        'power adapter': 'PWA', 'adapter': 'PWA', 'mouse pad': 'MSP', 'desktop mat': 'DKM',
        'power cable': 'PWC', 'telephone': 'TEL', 'mobile': 'MOB', 'wifi dongle': 'WFD',
        'wi-fi dongle': 'WFD', 'extension bord': 'EXB', 'extension board': 'EXB',
        'printer': 'PRT', 'usb hub': 'USBH'
    };

    let catCode = catMap[clean];
    if (!catCode) {
        const catUpper = String(category).toUpperCase().replace(/[^A-Z0-9]/g, '');
        catCode = catUpper.substring(0, 3) || 'AST';
    }

    const prefix = `${compCode}-${catCode}-`;
    let maxNum = 0;
    if (typeof assets !== 'undefined' && Array.isArray(assets)) {
        assets.forEach(a => {
            const s = String(a?.serial ?? a?.serial_tag ?? '').trim().toUpperCase();
            if (s.startsWith(prefix)) {
                const numPart = parseInt(s.replace(prefix, ''), 10);
                if (!isNaN(numPart) && numPart > maxNum) {
                    maxNum = numPart;
                }
            }
        });
    }

    serialInput.value = prefix + String(maxNum + 1).padStart(3, '0');
}  

async function addAssetFromModal(e) {
    if (e) e.preventDefault();
    const company = 'ARGOS';
    const targetTable = 'assets';
    const auditTable = 'audit_logs';

    const category = document.getElementById('modal-asset-category').value;
    const serial = document.getElementById('modal-asset-serial').value.trim();
    const status = document.getElementById('modal-asset-status').value;
    const date = document.getElementById('modal-asset-date').value;
    const warrantyDate = document.getElementById('modal-asset-warranty') ? document.getElementById('modal-asset-warranty').value : '';
    const vendor = document.getElementById('modal-asset-vendor').value.trim();
    const model = document.getElementById('modal-asset-model').value.trim();
    const ram = document.getElementById('modal-asset-ram') ? document.getElementById('modal-asset-ram').value.trim() : '';
    const processor = document.getElementById('modal-asset-processor') ? document.getElementById('modal-asset-processor').value.trim() : '';
    const graphics = document.getElementById('modal-asset-graphics') ? document.getElementById('modal-asset-graphics').value.trim() : '';
    const cost = document.getElementById('modal-asset-cost').value;
    const invoiceNo = document.getElementById('modal-asset-invoice-no').value.trim();

    if (!serial) {
        alert("Serial number is required!");
        return;
    }

    const pdfInput = document.getElementById('modal-asset-invoice-pdf');
    let invoicePdfName = '';
    if (pdfInput && pdfInput.files && pdfInput.files[0]) {
        invoicePdfName = pdfInput.files[0].name;
    }

    const serialUpper = serial.toUpperCase();
    const isDuplicate = Array.isArray(assets) && assets.some(a => {
        const existingSerial = String(a?.serial ?? a?.serial_tag ?? '').trim().toUpperCase();
        return existingSerial === serialUpper;
    });
    if (isDuplicate) {
        alert("Serial already exists!");
        return;
    }

    const newAsset = {
        company, serial, serial_tag: serial, category, status,
        assignedTo: '', date, warrantyDate, vendor, model,
        ram, processor, graphics, cost: Number(cost) || 0,
        invoiceNo, invoicePdf: invoicePdfName, maintenanceLogs: []
    };

    const dbAssetPayload = {
        company: company, serial_tag: serial, category: category, status: status,
        assigned_to: null, date: date || null, warranty_date: warrantyDate || null,
        vendor: vendor, model_number: model, ram: ram, processor: processor,
        graphics: graphics, cost: Number(cost) || 0, invoice_no: invoiceNo, maintenance_logs: []
    };

    const { error: assetError } = await db.from(targetTable).insert([dbAssetPayload]);
    if (assetError) {
        console.error("Supabase Insert Error:", assetError);
        alert("Database Error: " + assetError.message);
        return;
    }

    assets.push(newAsset);

    const logDetails = 'Hardware asset ' + serial + ' (' + category + ') added to inventory';
    const newLog = {
        timestamp: new Date().toLocaleString(),
        action: 'Asset Added',
        details: logDetails,
        user: sessionStorage.getItem('argos_logged_user') || 'Admin'
    };

    await db.from(auditTable).insert([newLog]);
    auditLogs.push(newLog);

    closeAssetModal();
    await refreshAllData();
    alert("Asset added successfully!");
}

async function addEmployeeFromModal(e) {
    if (e) e.preventDefault();
    const id = document.getElementById('modal-emp-id').value.trim();
    const name = document.getElementById('modal-emp-name').value.trim();
    const email = document.getElementById('modal-emp-email').value.trim();
    const dept = getModalDepartmentValue();
    if (!dept) return;

    if (employees.some(em => em.id === id)) { alert("ID exists!"); return; }

    const newEmp = { id, name, email, dept, assigned: [] };
    const dbEmpPayload = { id, name, email, dept, assigned: [] };

    const { error: empError } = await db.from('employees').insert([dbEmpPayload]);
    if (empError) {
        console.error("Supabase Employee Insert Error:", empError);
        alert("Database Error (Employee): " + empError.message);
        return;
    }

    employees.push(newEmp);

    const logDetails = 'Employee ' + name + ' (ID: ' + id + ') registered';
    const newLog = {
        timestamp: new Date().toLocaleString(),
        action: 'Employee Added',
        details: logDetails,
        user: sessionStorage.getItem('argos_logged_user') || 'Admin'
    };

    await db.from('audit_logs').insert([newLog]);
    auditLogs.push(newLog);

    closeEmployeeModal();
    await refreshAllData();
    alert("Employee added successfully!");
}

function openServiceModal() { document.getElementById('serviceModal').style.display = 'flex'; }
function closeServiceModal() { document.getElementById('serviceModal').style.display = 'none'; }

function handleSaveService(e) {
    if (e) e.preventDefault();
    const serial = document.getElementById('service-asset-select').value;
    const tech = document.getElementById('service-tech').value;
    const tasks = document.getElementById('service-tasks').value;
    serviceLogs.unshift({ serial, date: new Date().toISOString().split('T')[0], tech, tasks, status: 'Completed' });
    assignmentHistory.push({ type: 'PC Service', details: 'Maintenance performed on ' + serial + ' by ' + tech, date: new Date().toLocaleString() });
    saveData(); refreshAllData(); closeServiceModal();
    document.getElementById('serviceModal').querySelector('form').reset();
}

function openRequestModal() { document.getElementById('requestModal').style.display = 'flex'; }
function closeRequestModal() { document.getElementById('requestModal').style.display = 'none'; }
function closePrintModal() { document.getElementById('printModal').style.display = 'none'; }

async function submitAssetRequest(event) {
  if (event) event.preventDefault();

  const empId = document.getElementById("req-emp-id")?.value.trim() || "";
  const empName = document.getElementById("req-emp-name")?.value.trim() || "";
  const details = document.getElementById("req-details")?.value.trim() || "";

  if (!empId || !empName || !details) {
    alert("Please fill all required fields.");
    return;
  }

  const newRow = {
    emp_id: empId,
    emp_name: empName,
    details: details,
    status: "Pending",
    date: new Date().toISOString().split("T")[0],
  };

  const { error } = await db.from("asset_requests").insert([newRow]);
  if (error) {
    console.error("Error submitting request:", error);
    alert("Failed to submit request: " + error.message);
    return;
  }

  const newLog = {
    timestamp: new Date().toLocaleString(),
    action: "Asset Requested",
    details: `Asset requested by ${empName} (${empId}) - ${details}`
  };

  if (typeof auditLogs !== "undefined" && Array.isArray(auditLogs)) {
    auditLogs.unshift(newLog);
  }
  await db.from("audit_logs").insert([newLog]);

  if (event && event.target) event.target.reset();
  closeRequestModal();
  await fetchRequestsFromSupabase();
  renderRequestsTable();
  renderRequestsBadge();
}

function exportAssetsCSV() {
  const list = typeof assets !== "undefined" && Array.isArray(assets) ? assets : [];
  if (!list.length) {
    alert("No assets to export.");
    return;
  }

  const escapeHtml = (val) => {
    if (val === null || val === undefined) return "";
    return String(val).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/[\r\n]+/g, " ").trim();
  };

  const headers = ["Serial / Tag", "Model / Name", "Category", "Status", "Assigned To", "Purchase Date", "Vendor", "Cost (INR)"];

  const rows = list.map((a) => {
    const serial = a.serial_tag ?? a.serialTag ?? a.serial ?? "";
    const model = a.model_number ?? a.modelNumber ?? a.model ?? a.name ?? "";
    const category = a.category ?? "";
    const status = a.status ?? "";
    const assignedTo = a.assigned_to ?? a.assignedTo ?? "Unassigned";
    const purchaseDate = a.date ?? a.purchase_date ?? a.purchaseDate ?? "";
    const vendor = a.vendor ?? "";
    const rawCost = a.cost;
    const formattedCost = (rawCost !== null && rawCost !== undefined && rawCost !== "" && !isNaN(Number(rawCost)))
        ? `₹${Number(rawCost).toLocaleString("en-IN")}`
        : escapeHtml(rawCost ?? "");

    return `
      <tr>
        <td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(serial)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(model)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(category)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1; font-weight:bold;">${escapeHtml(status)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(assignedTo)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(purchaseDate)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1;">${escapeHtml(vendor)}</td>
        <td style="padding:7px 10px; border:1px solid #cbd5e1; text-align:right;">${formattedCost}</td>
      </tr>
    `;
  }).join("");

  const todayStr = new Date().toISOString().split("T")[0];
  const excelHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns="http://www.w3.org/TR/REC-html40">
    <head><meta charset="UTF-8"></head>
    <body style="font-family: Calibri, Arial, sans-serif; font-size: 11pt;">
      <table style="border-collapse: collapse; width: 100%;">
        <tr><td colspan="8" style="background-color: #0f172a; color: #ffffff; font-size: 16pt; font-weight: bold; padding: 12px 10px;">ARGOS ASSETS INVENTORY REPORT</td></tr>
        <tr><td colspan="8" style="background-color: #f1f5f9; color: #334155; font-size: 10pt; padding: 6px 10px;">Generated On: <strong>${todayStr}</strong> | Total Assets: <strong>${list.length}</strong></td></tr>
        <tr><td colspan="8" style="height: 8px;"></td></tr>
        <thead><tr>${headers.map((h) => `<th style="background-color: #4F46E5; color: #ffffff; font-weight: bold; padding: 9px 10px; border: 1px solid #4338CA; text-align: left;">${escapeHtml(h)}</th>`).join("")}</tr></thead>
        <tbody>${rows}</tbody>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob(["\uFEFF" + excelHtml], { type: "application/vnd.ms-excel;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", `assets_inventory_${todayStr}.xls`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}  

// --- PART 7: Deletion Logic, Global Refresh, Alerts & Bulk Import ---

async function deleteAsset(serial) {
    if (confirm("Delete " + serial + "?")) {
        assets = assets.filter(a => a.serial !== serial);
        await db.from('assets').delete().eq('serial_tag', serial);
        const newLog = { type: 'Asset Deleted', details: 'Asset ' + serial + ' removed from inventory' };
        assignmentHistory.push(newLog);
        saveData();
        await refreshAllData();
    }
}

async function deleteEmployee(empId) {
    if (confirm("Delete employee " + empId + "?")) {
        employees = employees.filter(e => e.id !== empId);
        await db.from('employees').delete().eq('id', empId);
        saveData();
        await refreshAllData();
    }
}

function toggleAssetSpecFields() {
    const categorySelect = document.getElementById('modal-asset-category');
    if (!categorySelect) return;
    const cat = categorySelect.value.toUpperCase();
    const specFields = document.getElementById('pc-spec-fields');
    if (!specFields) return;

    if (cat.includes('LAPTOP') || cat.includes('PC') || cat.includes('DESKTOP')) {
        specFields.style.display = 'block';
    } else {
        specFields.style.display = 'none';
    }
}

async function refreshAllData() {
    try {
        await fetchAssetsFromSupabase();
        await fetchEmployeesFromSupabase();
        await fetchRequestsFromSupabase();
        await fetchAuditLogsFromSupabase();
    } catch (err) {
        console.error("Error fetching data from Supabase:", err);
    }

    const totalEl = document.getElementById('stat-total');
    const assignedEl = document.getElementById('stat-assigned');
    const stockEl = document.getElementById('stat-stock');
    const empCountEl = document.getElementById('stat-employees');

    if (totalEl) totalEl.innerText = assets.length;
    if (assignedEl) assignedEl.innerText = assets.filter(a => a.status === 'Assigned').length;
    if (stockEl) stockEl.innerText = assets.filter(a => a.status === 'In Stock').length;
    if (empCountEl) empCountEl.innerText = employees.length;

    if (typeof filterAssetsTable === 'function') filterAssetsTable();
    if (typeof renderEmployeesTable === 'function') renderEmployeesTable();
    if (typeof renderDashboardChartsAndValuation === 'function') renderDashboardChartsAndValuation();
    if (typeof renderDashboardBreakdowns === 'function') renderDashboardBreakdowns();
    if (typeof renderRequestsTable === 'function') renderRequestsTable();
    if (typeof renderServiceTable === 'function') renderServiceTable();
    if (typeof renderAuditLogs === 'function') renderAuditLogs();
    if (typeof renderDashboardLogs === 'function') renderDashboardLogs();
    if (typeof checkWarrantyAlerts === 'function') checkWarrantyAlerts();
}

function closeEmployeeChallanModal() {
    const modal1 = document.getElementById('employeeChallanModal');
    const modal2 = document.getElementById('printModal');
    if (modal1) modal1.style.display = 'none';
    if (modal2) modal2.style.display = 'none';
}

function checkWarrantyAlerts() {
    const banner = document.getElementById('warranty-alert-banner');
    const textEl = document.getElementById('warranty-alert-text');
    if (!banner || !textEl) return;

    const today = new Date();
    const thirtyDaysLater = new Date();
    thirtyDaysLater.setDate(today.getDate() + 30);

    let expiringSoon = [];

    assets.forEach(a => {
        if (a.warrantyDate) {
            let wDate = new Date(a.warrantyDate);
            if (wDate <= thirtyDaysLater && wDate >= today) {
                expiringSoon.push('<strong>' + a.serial + '</strong> (' + a.category + ') - Expires on: ' + a.warrantyDate);
            }
        }
    });

    if (expiringSoon.length > 0) {
        banner.style.display = 'block';
        textEl.innerHTML = 'The following assets have warranties expiring within 30 days:<br>' + expiringSoon.join('<br>');
    } else {
        banner.style.display = 'none';
    }
}

// --- BULK CSV IMPORT FOR ASSETS ---
function openBulkImportModal() {
    const modal = document.getElementById('bulkImportModal');
    if (modal) modal.style.display = 'flex';
}

function closeBulkImportModal() {
    const modal = document.getElementById('bulkImportModal');
    if (modal) modal.style.display = 'none';
    const input = document.getElementById('csvFileInput');
    if (input) input.value = '';
}

function processCSVImport() {
    const fileInput = document.getElementById('csvFileInput');
    if (!fileInput || !fileInput.files || !fileInput.files[0]) {
        alert("Please select a CSV file first!");
        return;
    }

    const file = fileInput.files[0];
    const reader = new FileReader();

    reader.onload = async function(e) {
        try {
            const text = e.target.result;
            const lines = text.split(/\r\n|\n/).map(row => row.trim()).filter(row => row.length > 0);

            if (lines.length < 2) {
                alert("CSV file is empty or missing headers!");
                return;
            }

            const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
            let importedCount = 0;
            let skippedCount = 0;
            let newDbAssets = [];

            for (let i = 1; i < lines.length; i++) {
                const values = lines[i].split(',').map(v => v.trim());
                if (values.length === 0 || (values.length === 1 && values[0] === '')) continue;

                let rowData = {};
                headers.forEach((header, index) => {
                    rowData[header] = values[index] ? values[index].replace(/^["']|["']$/g, '') : '';
                });

                if (!rowData.serial || assets.some(a => a.serial === rowData.serial)) {
                    skippedCount++;
                    continue;
                }

                const assetObj = {
                    serial: rowData.serial,
                    category: rowData.category || 'Other',
                    status: rowData.status || 'In Stock',
                    assignedTo: '',
                    date: rowData.date || new Date().toISOString().split('T')[0],
                    warrantyDate: rowData.warrantydate || rowData.warrantyDate || '',
                    vendor: rowData.vendor || '',
                    model: rowData.model || '',
                    ram: rowData.ram || '',
                    processor: rowData.processor || '',
                    graphics: rowData.graphics || '',
                    cost: Number(rowData.cost) || 0,
                    invoiceNo: rowData.invoiceno || '',
                    invoicePdf: '',
                    maintenanceLogs: []
                };

                assets.push(assetObj);
                newDbAssets.push({
                    company: 'ARGOS',
                    serial_tag: assetObj.serial,
                    category: assetObj.category,
                    status: assetObj.status,
                    assigned_to: null,
                    date: assetObj.date,
                    warranty_date: assetObj.warrantyDate || null,
                    vendor: assetObj.vendor,
                    model_number: assetObj.model,
                    ram: assetObj.ram,
                    processor: assetObj.processor,
                    graphics: assetObj.graphics,
                    cost: assetObj.cost,
                    invoice_no: assetObj.invoiceNo,
                    maintenance_logs: []
                });
                importedCount++;
            }

            if (newDbAssets.length > 0) {
                await db.from('assets').insert(newDbAssets);
            }

            saveData();
            await refreshAllData();
            closeBulkImportModal();

            alert("Bulk Import Complete!\n✅ Successfully Imported: " + importedCount + "\n⚠️ Skipped (Duplicates/Invalid): " + skippedCount);
        } catch (err) {
            console.error("CSV Import Error:", err);
            alert("Error parsing CSV file. Please check file format.");
        }
    };

    reader.readAsText(file);
} 

// --- BULK CSV IMPORT FOR EMPLOYEES ---
function openEmployeeBulkImportModal() {
    const modal = document.getElementById('employeeBulkImportModal');
    if (modal) modal.style.display = 'flex';
}

function closeEmployeeBulkImportModal() {
    const modal = document.getElementById('employeeBulkImportModal');
    if (modal) modal.style.display = 'none';
    const input = document.getElementById('employeeCsvFileInput');
    if (input) input.value = '';
}

async function processEmployeeCSVImport() {
    const fileInput = document.getElementById('employeeCsvFileInput');
    if (!fileInput || !fileInput.files || !fileInput.files[0]) {
        alert("Please select an employee CSV file first!");
        return;
    }

    const file = fileInput.files[0];
    const reader = new FileReader();

    reader.onload = async function(e) {
        try {
            const text = e.target.result;
            const lines = text.split(/\r\n|\n/).map(row => row.trim()).filter(row => row.length > 0);

            if (lines.length < 2) {
                alert("CSV file is empty or missing headers!");
                return;
            }

            const headers = lines[0].split(',').map(h => h.trim().toLowerCase());
            let importedCount = 0;
            let skippedCount = 0;
            let newEmployeesList = [];

            for (let i = 1; i < lines.length; i++) {
                const values = lines[i].split(',').map(v => v.trim());
                if (values.length === 0 || (values.length === 1 && values[0] === '')) continue;

                let rowData = {};
                headers.forEach((header, index) => {
                    rowData[header] = values[index] ? values[index].replace(/^["']|["']$/g, '') : '';
                });

                const empId = rowData.id || rowData.empid || rowData.emp_id || '';
                const empName = rowData.name || rowData.empname || rowData.employee_name || '';
                const empEmail = rowData.email || rowData.empemail || '';
                const empDept = rowData.dept || rowData.department || 'General';

                if (!empId || employees.some(em => em.id.toLowerCase() === empId.toLowerCase())) {
                    skippedCount++;
                    continue;
                }

                const newEmp = { id: empId, name: empName, email: empEmail, dept: empDept, assigned: [] };
                employees.push(newEmp);
                newEmployeesList.push({ id: empId, name: empName, email: empEmail, dept: empDept, assigned: [] });
                importedCount++;
            }

            if (newEmployeesList.length > 0) {
                await db.from('employees').insert(newEmployeesList);
            }

            saveData();
            await refreshAllData();
            closeEmployeeBulkImportModal();

            alert("Employee Bulk Import Complete!\n✅ Successfully Imported: " + importedCount + "\n⚠️ Skipped (Duplicates/Invalid): " + skippedCount);
        } catch (err) {
            console.error("Employee CSV Import Error:", err);
            alert("Error parsing CSV file. Please check file format.");
        }
    };

    reader.readAsText(file);
}

// --- PART 8: Maintenance & Consumables ---

let currentMaintSerial = null;

function openMaintenanceModal(serial) {
    currentMaintSerial = serial;
    const modal = document.getElementById('maintenanceModal');
    const infoEl = document.getElementById('maintAssetInfo');
    if (modal) modal.style.display = 'flex';

    let asset = assets.find(a => a.serial === serial);
    if (asset) {
        if (!asset.maintenanceLogs) asset.maintenanceLogs = [];
        if (infoEl) {
            infoEl.innerHTML = "Managing repairs for Asset: <strong>" + asset.serial + "</strong> (" + (asset.category || 'Asset') + " - " + (asset.model || 'N/E') + ")";
        }
        renderMaintenanceTimeline();
    }
}

function closeMaintenanceModal() {
    const modal = document.getElementById('maintenanceModal');
    if (modal) modal.style.display = 'none';
    currentMaintSerial = null;
}

function saveMaintenanceLog() {
    if (!currentMaintSerial) return;
    const dateEl = document.getElementById('maintDate');
    const costEl = document.getElementById('maintCost');
    const issueEl = document.getElementById('maintIssue');

    if (!dateEl || !issueEl) return;

    const date = dateEl.value;
    const cost = costEl.value;
    const issue = issueEl.value;

    if (!date || !issue) {
        alert("Please enter both date and issue description!");
        return;
    }

    let asset = assets.find(a => a.serial === currentMaintSerial);
    if (asset) {
        if (!asset.maintenanceLogs) asset.maintenanceLogs = [];
        asset.maintenanceLogs.push({ date: date, cost: Number(cost) || 0, issue: issue });

        saveData();
        refreshAllData();

        dateEl.value = '';
        costEl.value = '';
        issueEl.value = '';

        renderMaintenanceTimeline();
        alert("Repair log added successfully!");
    }
}

function renderMaintenanceTimeline() {
    const listEl = document.getElementById('maintTimelineList');
    if (!listEl) return;

    let asset = assets.find(a => a.serial === currentMaintSerial);
    if (!asset || !asset.maintenanceLogs || asset.maintenanceLogs.length === 0) {
        listEl.innerHTML = '<p style="font-size: 12px; color: #94A3B8; text-align: center; padding: 10px;">No repair history recorded yet.</p>';
        return;
    }

    let html = '';
    let sortedLogs = [...asset.maintenanceLogs].sort((a, b) => new Date(b.date) - new Date(a.date));

    sortedLogs.forEach(log => {
        html += '<div style="border-left: 2px solid #0284C7; padding-left: 10px; margin-bottom: 10px;">' +
                    '<div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 600; color: #1E293B;">' +
                        '<span>📅 ' + (log.date || '') + '</span>' +
                        '<span style="color: #0D9488;">Cost: ₹' + (log.cost || 0) + '</span>' +
                    '</div>' +
                    '<p style="font-size: 12px; color: #475569; margin-top: 3px;">' + (log.issue || '') + '</p>' +
                '</div>';
    });
    listEl.innerHTML = html;
}

let consumablesStock = JSON.parse(localStorage.getItem('argos_consumables')) || [];

function openConsumablesModal() {
    const modal = document.getElementById('consumablesModal');
    if (modal) modal.style.display = 'flex';
    renderConsumablesTable();
}

function closeConsumablesModal() {
    const modal = document.getElementById('consumablesModal');
    if (modal) modal.style.display = 'none';
}

function addConsumableItem() {
    const nameEl = document.getElementById('consName');
    const qtyEl = document.getElementById('consQty');
    const minQtyEl = document.getElementById('consMinQty');

    if (!nameEl || !qtyEl || !minQtyEl) return;

    const name = nameEl.value.trim();
    const qty = Number(qtyEl.value);
    const minQty = Number(minQtyEl.value) || 2;

    if (!name || isNaN(qty)) {
        alert("Please enter a valid item name and quantity!");
        return;
    }

    consumablesStock.push({ id: 'CONS-' + Date.now(), name: name, qty: qty, minQty: minQty });
    saveConsumablesData();
    renderConsumablesTable();

    nameEl.value = '';
    qtyEl.value = '';
    minQtyEl.value = '';
    alert("Consumable item added successfully!");
}

function updateConsumableQty(id, change) {
    let item = consumablesStock.find(c => c.id === id);
    if (item) {
        item.qty += change;
        if (item.qty < 0) item.qty = 0;
        saveConsumablesData();
        renderConsumablesTable();
    }
}

function deleteConsumableItem(id) {
    if (confirm("Are you sure you want to delete this item?")) {
        consumablesStock = consumablesStock.filter(c => c.id !== id);
        saveConsumablesData();
        renderConsumablesTable();
    }
}

function saveConsumablesData() {
    localStorage.setItem('argos_consumables', JSON.stringify(consumablesStock));
}

function renderConsumablesTable() {
    const tbody = document.getElementById('consumablesTableBody');
    if (!tbody) return;

    if (consumablesStock.length === 0) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align: center; color: #94A3B8; padding: 12px;">No consumables stock recorded yet.</td></tr>';
        return;
    }

    let html = '';
    consumablesStock.forEach(item => {
        let isLowStock = item.qty <= item.minQty;
        html += `
            <tr style="border-bottom: 1px solid #E2E8F0;">
                <td style="padding: 8px; font-weight: 500;">${item.name}</td>
                <td style="padding: 8px; color: ${isLowStock ? '#EF4444' : '#1E293B'}; font-weight: ${isLowStock ? 'bold' : 'normal'};">
                    ${item.qty} ${isLowStock ? '⚠️ (Low)' : ''}
                </td>
                <td style="padding: 8px;">${item.minQty}</td>
                <td style="padding: 8px; text-align: center;">
                    <button class="btn" style="background: #10B981; padding: 2px 6px; font-size: 10px; margin-right: 4px;" onclick="updateConsumableQty('${item.id}', 1)">+ Qty</button>
                    <button class="btn" style="background: #F59E0B; padding: 2px 6px; font-size: 10px; margin-right: 4px;" onclick="updateConsumableQty('${item.id}', -1)">- Qty</button>
                    <button class="btn" style="background: #EF4444; padding: 2px 6px; font-size: 10px;" onclick="deleteConsumableItem('${item.id}')">Del</button>
                </td>
            </tr>
        `;
    });
    tbody.innerHTML = html;
}

function openAssetHistory(serial) {
    const modal = document.getElementById('assetHistoryModal');
    const title = document.getElementById('history-modal-title');
    const content = document.getElementById('history-modal-content');

    if (!modal) return;

    let asset = assets.find(a => a.serial === serial);
    if (title) {
        let catStr = asset ? " (" + asset.category + ")" : "";
        title.innerText = "Asset History: " + serial + catStr;
    }

    let logs = auditLogs.filter(function(h) {
        return h.details && h.details.includes(serial);
    });

    if (!content) return;

    if (logs.length === 0) {
        content.innerHTML = '<p style="color: #64748B; text-align: center; padding: 20px;">Abhi tak is asset ki koi history log nahi hai.</p>';
    } else {
        let html = '<table style="width: 100%; border-collapse: collapse; font-size: 13px;">';
        html += '<tr style="background: #F1F5F9; text-align: left;"><th style="padding: 8px;">Date</th><th style="padding: 8px;">Action</th><th style="padding: 8px;">Details</th></tr>';

        logs.forEach(function(h) {
            let d = h.timestamp || h.date || 'N/A';
            let act = h.action || h.type || 'Log';
            let det = h.details || 'N/A';
            html += '<tr style="border-bottom: 1px solid #E2E8F0;"><td style="padding: 8px;">' + d + '</td><td style="padding: 8px; font-weight: 600; color: #4F46E5;">' + act + '</td><td style="padding: 8px;">' + det + '</td></tr>';
        });
        html += '</table>';
        content.innerHTML = html;
    }
    modal.style.display = 'flex';
}

function closeAssetHistoryModal() {
    const modal = document.getElementById('assetHistoryModal');
    if (modal) modal.style.display = 'none';
}

function showCenterAlert(message, confirmLabel = null, onConfirm = null) {
    const existing = document.getElementById('custom-center-alert');
    if (existing) existing.remove();

    const alertBox = document.createElement('div');
    alertBox.id = 'custom-center-alert';
    alertBox.style.cssText = `
        position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%);
        background: #ffffff; padding: 24px 32px; border-radius: 12px;
        box-shadow: 0 10px 30px rgba(0,0,0,0.25); z-index: 99999;
        text-align: center; border: 1px solid #e2e8f0; min-width: 320px; max-width: 440px;
    `;

    const actionButtonsHtml = confirmLabel
        ? `
            <div style="display:flex; gap:10px; justify-content:center; margin-top:4px;">
                <button type="button" onclick="document.getElementById('custom-center-alert').remove()" style="background:#64748b; color:#fff; border:none; padding:8px 16px; border-radius:6px; cursor:pointer; font-size:13px;">Cancel</button>
                <button type="button" id="center-alert-confirm-btn" style="background:#0d9488; color:#fff; border:none; padding:8px 16px; border-radius:6px; cursor:pointer; font-size:13px;">${confirmLabel}</button>
            </div>
          `
        : `
            <button type="button" onclick="document.getElementById('custom-center-alert').remove()" style="background:#0f172a; color:#fff; border:none; padding:8px 18px; border-radius:6px; cursor:pointer; font-size:13px;">OK</button>
          `;

    alertBox.innerHTML = `
        <p style="font-size: 15px; font-weight: 600; color: #1e293b; margin-bottom: 16px; line-height: 1.5;">${message}</p>
        ${actionButtonsHtml}
    `;

    document.body.appendChild(alertBox);

    if (confirmLabel && typeof onConfirm === 'function') {
        const confirmBtn = document.getElementById('center-alert-confirm-btn');
        if (confirmBtn) {
            confirmBtn.onclick = () => {
                alertBox.remove();
                onConfirm();
            };
        }
    }
} 

// --- PART 9: Custom Dropdown & Transfer Logic ---

function openEmpDropdown(type) {
    const otherList = document.getElementById(type === 'old' ? 'new-emp-custom-list' : 'old-emp-custom-list');
    if (otherList) otherList.style.display = 'none';
    filterEmpDropdown(type);
}

function filterEmpDropdown(type) {
    const input = document.getElementById(type === 'old' ? 'search-old-employee' : 'transfer-new-emp-select');
    const listDiv = document.getElementById(type === 'old' ? 'old-emp-custom-list' : 'new-emp-custom-list');
    if (!input || !listDiv) return;

    const query = input.value.toLowerCase().trim();
    const filtered = employees.filter(emp => {
        const name = (emp.name || '').toLowerCase();
        const id = (emp.id || '').toLowerCase();
        return name.includes(query) || id.includes(query);
    });

    listDiv.innerHTML = '';
    if (filtered.length === 0) {
        listDiv.innerHTML = '<div style="padding: 10px 14px; color: #64748b; font-size: 13px;">No employee found</div>';
    } else {
        filtered.forEach(emp => {
            const name = emp.name || '';
            const id = emp.id || '';
            const dept = emp.dept || '';

            const item = document.createElement('div');
            item.style.cssText = 'padding: 10px 14px; cursor: pointer; font-size: 13.5px; border-bottom: 1px solid #f1f5f9; transition: background 0.15s;';
            item.innerHTML = `<strong>${name}</strong> <span style="color: #64748b; font-size: 12px;">(${id}${dept ? ' - ' + dept : ''})</span>`;

            item.onmouseover = () => item.style.background = '#f1f5f9';
            item.onmouseout = () => item.style.background = '#ffffff';
            item.onclick = () => selectEmpFromDropdown(type, id, name);

            listDiv.appendChild(item);
        });
    }
    listDiv.style.display = 'block';
}

function selectEmpFromDropdown(type, empId, empName) {
    const input = document.getElementById(type === 'old' ? 'search-old-employee' : 'transfer-new-emp-select');
    const hiddenId = document.getElementById(type === 'old' ? 'selected-old-emp-id' : 'selected-new-emp-id');
    const listDiv = document.getElementById(type === 'old' ? 'old-emp-custom-list' : 'new-emp-custom-list');

    if (input) input.value = `${empName} (${empId})`;
    if (hiddenId) hiddenId.value = empId;
    if (listDiv) listDiv.style.display = 'none';

    if (type === 'old') {
        const oldEmpDisplay = document.getElementById('transfer-old-emp');
        if (oldEmpDisplay) oldEmpDisplay.value = `${empName} (${empId})`;
        loadAssetsForSelectedOldEmployee(empId);
    }
}

function loadAssetsForSelectedOldEmployee(empId) {
    const assetDropdown = document.getElementById('select-assigned-asset-dropdown');
    if (!assetDropdown) return;

    const emp = employees.find(e => e.id === empId);
    const empAssignedSerials = (emp && Array.isArray(emp.assigned)) ? emp.assigned : [];

    const assignedAssets = assets.filter(a => {
        const assignedTo = a.assignedTo;
        const serial = a.serial;
        return assignedTo === empId || empAssignedSerials.includes(serial);
    });

    assetDropdown.innerHTML = '';
    if (assignedAssets.length === 0) {
        assetDropdown.innerHTML = '<option value="">No assets assigned to this employee</option>';
        return;
    }

    assetDropdown.innerHTML = '<option value="">-- Select asset to transfer --</option>';
    assignedAssets.forEach(ast => {
        const serial = ast.serial;
        const category = ast.category || 'Asset';
        const model = ast.model || '';

        const opt = document.createElement('option');
        opt.value = serial;
        opt.textContent = `${serial} - ${category} (${model})`;
        assetDropdown.appendChild(opt);
    });
}

document.addEventListener('click', function(e) {
    if (!e.target.closest('#search-old-employee') && !e.target.closest('#old-emp-custom-list')) {
        const oldList = document.getElementById('old-emp-custom-list');
        if (oldList) oldList.style.display = 'none';
    }
    if (!e.target.closest('#transfer-new-emp-select') && !e.target.closest('#new-emp-custom-list')) {
        const newList = document.getElementById('new-emp-custom-list');
        if (newList) newList.style.display = 'none';
    }
});

// --- PART 10: Return Assets Logic ---

function openReturnEmpDropdown() {
    filterReturnEmpDropdown();
}

function filterReturnEmpDropdown() {
    const input = document.getElementById('return-employee-search');
    const listDiv = document.getElementById('return-emp-custom-list');
    if (!input || !listDiv) return;

    const query = input.value.toLowerCase().trim();
    const filtered = employees.filter(emp => {
        const name = (emp.name || '').toLowerCase();
        const id = (emp.id || '').toLowerCase();
        return name.includes(query) || id.includes(query);
    });

    listDiv.innerHTML = '';
    if (filtered.length === 0) {
        listDiv.innerHTML = '<div style="padding: 10px 14px; color: #64748b; font-size: 13px;">No employee found</div>';
    } else {
        filtered.forEach(emp => {
            const name = emp.name || '';
            const id = emp.id || '';
            const dept = emp.dept || '';

            const item = document.createElement('div');
            item.style.cssText = 'padding: 10px 14px; cursor: pointer; font-size: 13.5px; border-bottom: 1px solid #f1f5f9; transition: background 0.15s;';
            item.innerHTML = `<strong>${name}</strong> <span style="color: #64748b; font-size: 12px;">(${id}${dept ? ' - ' + dept : ''})</span>`;

            item.onmouseover = () => item.style.background = '#f1f5f9';
            item.onmouseout = () => item.style.background = '#ffffff';
            item.onclick = () => selectReturnEmployee(id, name);

            listDiv.appendChild(item);
        });
    }
    listDiv.style.display = 'block';
}

function selectReturnEmployee(empId, empName) {
    const input = document.getElementById('return-employee-search');
    const hiddenId = document.getElementById('selected-return-emp-id');
    const listDiv = document.getElementById('return-emp-custom-list');
    const holderInput = document.getElementById('return-current-holder');

    if (input) input.value = `${empName} (${empId})`;
    if (hiddenId) hiddenId.value = empId;
    if (listDiv) listDiv.style.display = 'none';
    if (holderInput) holderInput.value = `${empName} (${empId})`;

    loadAssetsForReturnEmployee(empId);
}

function loadAssetsForReturnEmployee(empId) {
    const assetDropdown = document.getElementById('return-asset-dropdown');
    if (!assetDropdown) return;

    const emp = employees.find(e => e.id === empId);
    const empAssignedSerials = (emp && Array.isArray(emp.assigned)) ? emp.assigned : [];

    const assignedAssets = assets.filter(a => {
        const assignedTo = a.assignedTo;
        const serial = a.serial;
        return assignedTo === empId || empAssignedSerials.includes(serial);
    });

    assetDropdown.innerHTML = '';
    if (assignedAssets.length === 0) {
        assetDropdown.innerHTML = '<option value="">No assets assigned to this employee</option>';
        return;
    }

    assetDropdown.innerHTML = '<option value="">-- Select asset to return --</option>';

    const allOpt = document.createElement('option');
    allOpt.value = 'RETURN_ALL';
    allOpt.textContent = `🚀 Return All Assets (${assignedAssets.length} Assets)`;
    allOpt.style.fontWeight = 'bold';
    allOpt.style.color = '#0d9488';
    assetDropdown.appendChild(allOpt);

    assignedAssets.forEach(ast => {
        const serial = ast.serial;
        const category = ast.category || 'Asset';
        const model = ast.model || '';

        const opt = document.createElement('option');
        opt.value = serial;
        opt.textContent = `${serial} - ${category} (${model})`;
        assetDropdown.appendChild(opt);
    });
}

document.addEventListener('click', function(e) {
    if (!e.target.closest('#return-employee-search') && !e.target.closest('#return-emp-custom-list')) {
        const list = document.getElementById('return-emp-custom-list');
        if (list) list.style.display = 'none';
    }
});

async function returnAssetToStock(e) {
    if (e) e.preventDefault();

    const empId = document.getElementById('selected-return-emp-id')?.value || '';
    const selectedVal = document.getElementById('return-asset-dropdown')?.value || '';
    const reason = document.getElementById('return-reason')?.value.trim() || 'Returned to stock';

    if (!empId) {
        showCenterAlert("Please select an employee!");
        return;
    }
    if (!selectedVal) {
        showCenterAlert("Please select an asset or 'Return All Assets'!");
        return;
    }

    const emp = employees.find(em => em.id === empId);
    if (!emp) {
        showCenterAlert("Invalid employee selection!");
        return;
    }

    const empAssignedSerials = (emp && Array.isArray(emp.assigned)) ? emp.assigned : [];
    const empAssets = assets.filter(a => {
        const assignedTo = a.assignedTo;
        const serial = a.serial;
        return assignedTo === empId || empAssignedSerials.includes(serial);
    });

    if (selectedVal === 'RETURN_ALL') {
        for (const ast of empAssets) {
            ast.assignedTo = '';
            ast.status = 'In Stock';
            await db.from('assets').update({ assigned_to: null, status: 'In Stock' }).eq('serial_tag', ast.serial);
        }

        const count = empAssets.length;
        emp.assigned = [];
        await db.from('employees').update({ assigned: [] }).eq('id', emp.id);

        const logDetails = `All ${count} assets returned to stock from ${emp.name} (${emp.id}) | Reason: ${reason}`;
        const newLog = {
            timestamp: new Date().toLocaleString(),
            action: 'Assets Returned (Bulk)',
            details: logDetails,
            user: sessionStorage.getItem('argos_logged_user') || 'Admin'
        };
        auditLogs.push(newLog);
        await db.from('audit_logs').insert([newLog]);

        showCenterAlert(`Successfully returned all ${count} assets to stock!`);
    } else {
        const asset = assets.find(a => a.serial === selectedVal);
        if (!asset) {
            showCenterAlert("Selected asset not found!");
            return;
        }

        emp.assigned = (emp.assigned || []).filter(s => s !== asset.serial);
        await db.from('employees').update({ assigned: emp.assigned }).eq('id', emp.id);

        asset.assignedTo = '';
        asset.status = 'In Stock';
        await db.from('assets').update({ assigned_to: null, status: 'In Stock' }).eq('serial_tag', asset.serial);

        const logDetails = `Asset ${asset.serial} returned to stock from ${emp.name} (${emp.id}) | Reason: ${reason}`;
        const newLog = {
            timestamp: new Date().toLocaleString(),
            action: 'Asset Returned',
            details: logDetails,
            user: sessionStorage.getItem('argos_logged_user') || 'Admin'
        };
        auditLogs.push(newLog);
        await db.from('audit_logs').insert([newLog]);

        showCenterAlert("Asset successfully returned to stock!");
    }

    saveData();
    refreshAllData();

    document.getElementById('return-employee-search').value = '';
    document.getElementById('selected-return-emp-id').value = '';
    document.getElementById('return-current-holder').value = '';
    document.getElementById('return-asset-dropdown').innerHTML = '<option value="">First select an employee...</option>';
    document.getElementById('return-reason').value = '';
}

window.alert = function(message) {
    showCenterAlert(message);
};

function renderDashboardLogs() {
    const tbody = document.getElementById('dashboard-recent-logs');
    if (!tbody) return;
    tbody.innerHTML = '';

    const logsArray = (typeof auditLogs !== 'undefined' && Array.isArray(auditLogs)) ? auditLogs : [];

    if (logsArray.length > 0) {
        const recent = logsArray.slice(0, 8);
        recent.forEach(log => {
            const tr = document.createElement('tr');
            tr.innerHTML = `
                <td>${log.timestamp || log.time || log.created_at || '-'}</td>
                <td><span class="badge" style="background: #EEF2FF; color: #4338CA;">${log.action || '-'}</span></td>
                <td>${log.details || '-'}</td>
            `;
            tbody.appendChild(tr);
        });
    } else {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align: center; color: var(--text-muted);">No activity recorded.</td></tr>`;
    }
}

// --- PART 11: Department Management ---

const ARGOS_DEPT_KEY = "argos_departments_list";
const ARGOS_DEFAULT_DEPTS = [
  "IT Support", "Hardware Ops", "HR & Admin", "Finance",
  "Operations", "Sales", "Logistics", "Marketing", "Engineering"
];

function getArgosDepartments() {
  try {
    const saved = JSON.parse(localStorage.getItem(ARGOS_DEPT_KEY) || "[]");
    const existingFromEmployees =
      typeof employees !== "undefined" && Array.isArray(employees)
        ? employees.map((e) => (e.dept || e.department || "").trim()).filter(Boolean)
        : [];

    return [...new Set([...ARGOS_DEFAULT_DEPTS, ...existingFromEmployees, ...saved])]
      .sort((a, b) => a.localeCompare(b));
  } catch (err) {
    return [...ARGOS_DEFAULT_DEPTS];
  }
}

function populateModalDepartments(selectedDept = "") {
  const selectEl = document.getElementById("modal-emp-dept");
  const newBox = document.getElementById("modal-new-dept-box");
  if (!selectEl) return;

  if (newBox) newBox.style.display = "none";

  const depts = getArgosDepartments();
  selectEl.innerHTML = '<option value="">-- Select Department --</option>';

  depts.forEach((dept) => {
    const opt = document.createElement("option");
    opt.value = dept;
    opt.textContent = dept;
    if (selectedDept && dept.toLowerCase() === selectedDept.toLowerCase()) {
      opt.selected = true;
    }
    selectEl.appendChild(opt);
  });

  const addOption = document.createElement("option");
  addOption.value = "_ADD_NEW_DEPT_";
  addOption.textContent = "+ Add Department";
  selectEl.appendChild(addOption);
}

function onModalDeptChange(selectEl) {
  const newBox = document.getElementById("modal-new-dept-box");
  const newInput = document.getElementById("modal-new-dept-input");

  if (selectEl.value === "_ADD_NEW_DEPT_") {
    if (newBox) newBox.style.display = "flex";
    if (newInput) {
      newInput.value = "";
      newInput.focus();
    }
  } else {
    if (newBox) newBox.style.display = "none";
  }
}

function saveNewModalDepartment() {
  const newInput = document.getElementById("modal-new-dept-input");
  const selectEl = document.getElementById("modal-emp-dept");
  const newBox = document.getElementById("modal-new-dept-box");
  if (!newInput || !selectEl) return;

  const cleanName = newInput.value.trim().replace(/\s+/g, " ");
  if (!cleanName) {
    alert("Please enter a department name.");
    newInput.focus();
    return;
  }

  const saved = JSON.parse(localStorage.getItem(ARGOS_DEPT_KEY) || "[]");
  const allDepts = getArgosDepartments();
  const alreadyExists = allDepts.find((d) => d.toLowerCase() === cleanName.toLowerCase());

  if (!alreadyExists) {
    saved.push(cleanName);
    localStorage.setItem(ARGOS_DEPT_KEY, JSON.stringify(saved));
  }

  const finalDept = alreadyExists || cleanName;
  populateModalDepartments(finalDept);
  if (newBox) newBox.style.display = "none";
}

function cancelNewModalDepartment() {
  const newBox = document.getElementById("modal-new-dept-box");
  const selectEl = document.getElementById("modal-emp-dept");
  if (newBox) newBox.style.display = "none";
  if (selectEl && selectEl.value === "_ADD_NEW_DEPT_") {
    selectEl.value = "";
  }
}

function getModalDepartmentValue() {
  const selectEl = document.getElementById("modal-emp-dept");
  const newInput = document.getElementById("modal-new-dept-input");
  if (!selectEl) return "";

  if (selectEl.value === "_ADD_NEW_DEPT_") {
    const typed = newInput ? newInput.value.trim().replace(/\s+/g, " ") : "";
    if (!typed) {
      alert("Please select a department or enter a new department name.");
      return "";
    }
    const saved = JSON.parse(localStorage.getItem(ARGOS_DEPT_KEY) || "[]");
    if (!getArgosDepartments().some((d) => d.toLowerCase() === typed.toLowerCase())) {
      saved.push(typed);
      localStorage.setItem(ARGOS_DEPT_KEY, JSON.stringify(saved));
    }
    return typed;
  }

  return selectEl.value;
}

