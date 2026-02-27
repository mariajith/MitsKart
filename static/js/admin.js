// ── STATE ─────────────────────────────────────────────────
const ADMIN_USER = 'admin';
const ADMIN_PASS = 'mitskart@admin';

let allUsers = [];
let allListings = [];
let allOrders = [];
let confirmCallback = null;

// ── LOGIN ──────────────────────────────────────────────────
function adminLogin() {
  const user = document.getElementById('adminUser').value.trim();
  const pass = document.getElementById('adminPass').value;
  if (user === ADMIN_USER && pass === ADMIN_PASS) {
    document.getElementById('loginScreen').style.display = 'none';
    document.getElementById('adminDash').style.display = 'flex';
    loadOverview();
  } else {
    document.getElementById('loginError').textContent = 'Invalid credentials. Try admin / mitskart@admin';
  }
}

function adminLogout() {
  document.getElementById('loginScreen').style.display = 'flex';
  document.getElementById('adminDash').style.display = 'none';
  document.getElementById('adminUser').value = '';
  document.getElementById('adminPass').value = '';
}

// ── TAB SWITCHING ──────────────────────────────────────────
function showTab(name, btn) {
  document.querySelectorAll('.tab-content').forEach(t => t.style.display = 'none');
  document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
  document.getElementById('tab-' + name).style.display = 'block';
  btn.classList.add('active');
  if (name === 'overview')  loadOverview();
  if (name === 'users')     loadUsers();
  if (name === 'listings')  loadListings();
  if (name === 'orders')    loadOrders();
  if (name === 'analytics') loadAnalytics();
}

// ── OVERVIEW ──────────────────────────────────────────────
async function loadOverview() {
  const [usersRes, listingsRes, ordersRes] = await Promise.all([
    fetch('/admin/api/users'),
    fetch('/admin/api/listings'),
    fetch('/admin/api/orders')
  ]);
  allUsers    = await usersRes.json();
  allListings = await listingsRes.json();
  allOrders   = await ordersRes.json();

  const activeListings = allListings.filter(l => l.is_active);
  const totalGMV = allOrders.reduce((sum, o) => sum + (o.price || 0), 0);
  const businessUsers = allUsers.filter(u => u.is_business);
  const pendingOrders = allOrders.filter(o => o.status === 'pending');

  document.getElementById('totalUsers').textContent     = allUsers.length;
  document.getElementById('totalListings').textContent  = activeListings.length;
  document.getElementById('totalOrders').textContent    = allOrders.length;
  document.getElementById('totalRevenue').textContent   = '₹' + totalGMV.toFixed(0);
  document.getElementById('totalBusiness').textContent  = businessUsers.length;
  document.getElementById('pendingOrders').textContent  = pendingOrders.length;

  // Recent activity — last 6 orders/listings combined
  const activity = [
    ...allOrders.slice(0, 4).map(o => ({
      type: 'order', msg: `${o.buyer_name} ordered "${o.title}"`,
      time: o.created_at, dot: 'dot-green'
    })),
    ...allListings.slice(0, 4).map(l => ({
      type: 'listing', msg: `${l.seller_name} listed "${l.title}" for ₹${l.price}`,
      time: l.created_at, dot: 'dot-yellow'
    })),
    ...allUsers.slice(0, 3).map(u => ({
      type: 'user', msg: `${u.name} joined as ${u.is_business ? 'business seller' : 'student'}`,
      time: u.created_at, dot: 'dot-blue'
    }))
  ].sort((a, b) => new Date(b.time) - new Date(a.time)).slice(0, 8);

  document.getElementById('recentActivity').innerHTML = activity.map(a => `
    <div class="activity-item">
      <div class="activity-dot ${a.dot}"></div>
      <div>
        <div>${a.msg}</div>
        <div class="activity-time">${timeAgo(a.time)}</div>
      </div>
    </div>`).join('') || '<p style="color:var(--text-muted);font-size:13px">No activity yet.</p>';

  // Category breakdown
  const cats = {};
  allListings.forEach(l => { cats[l.category] = (cats[l.category] || 0) + 1; });
  const total = allListings.length || 1;
  const catEmoji = {textbooks:'📚', lab:'🧪', food:'🍰', handmade:'🎨', other:'📦'};
  document.getElementById('categoryBreakdown').innerHTML = Object.entries(cats)
    .sort((a,b) => b[1]-a[1])
    .map(([cat, count]) => `
      <div class="cat-bar-row">
        <div class="cat-bar-label">
          <span>${catEmoji[cat]||'📦'} ${cat}</span>
          <span>${count}</span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width:${(count/total*100).toFixed(0)}%"></div>
        </div>
      </div>`).join('') || '<p style="color:var(--text-muted);font-size:13px">No listings yet.</p>';
}

// ── USERS ─────────────────────────────────────────────────
async function loadUsers() {
  const res = await fetch('/admin/api/users');
  allUsers = await res.json();
  renderUsers(allUsers);
  document.getElementById('userCount').textContent = allUsers.length + ' users';
}

function renderUsers(users) {
  const tbody = document.getElementById('usersBody');
  if (!users.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="8">No users found</td></tr>';
    return;
  }
  tbody.innerHTML = users.map(u => `
    <tr>
      <td style="color:var(--text-muted)">#${u.id}</td>
      <td><strong>${esc(u.name)}</strong></td>
      <td style="color:var(--text-muted)">${esc(u.email)}</td>
      <td><span class="badge ${u.is_business ? 'badge-business' : 'badge-student'}">${u.is_business ? '🏪 Business' : '🎓 Student'}</span></td>
      <td style="color:var(--text-muted);font-size:12px">${fmtDate(u.created_at)}</td>
      <td>${u.listing_count || 0}</td>
      <td>${u.order_count || 0}</td>
      <td>
        <button class="btn btn-danger small" onclick="confirmDelete('user', ${u.id}, '${esc(u.name)}')">Delete</button>
      </td>
    </tr>`).join('');
}

function filterUsers() {
  const q = document.getElementById('userSearch').value.toLowerCase();
  const filtered = allUsers.filter(u =>
    u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
  );
  renderUsers(filtered);
  document.getElementById('userCount').textContent = filtered.length + ' users';
}

// ── LISTINGS ───────────────────────────────────────────────
async function loadListings() {
  const res = await fetch('/admin/api/listings');
  allListings = await res.json();
  renderListings(allListings);
}

function renderListings(listings) {
  const tbody = document.getElementById('listingsBody');
  if (!listings.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="8">No listings found</td></tr>';
    return;
  }
  const catEmoji = {textbooks:'📚', lab:'🧪', food:'🍰', handmade:'🎨', other:'📦'};
  tbody.innerHTML = listings.map(l => {
    const statusBadge = !l.is_active ? '<span class="badge badge-expired">Expired</span>'
      : l.is_sold ? '<span class="badge badge-sold">Sold</span>'
      : '<span class="badge badge-active">Active</span>';
    return `
    <tr>
      <td style="color:var(--text-muted)">#${l.id}</td>
      <td><strong>${esc(l.title)}</strong></td>
      <td style="color:var(--text-muted)">${esc(l.seller_name)}</td>
      <td>${catEmoji[l.category]||'📦'} ${l.category}</td>
      <td style="color:var(--accent);font-weight:700">₹${l.price}</td>
      <td>${statusBadge}</td>
      <td style="color:var(--text-muted);font-size:12px">${fmtDate(l.created_at)}</td>
      <td>
        ${l.is_active ? `<button class="btn btn-danger small" onclick="confirmDelete('listing', ${l.id}, '${esc(l.title)}')">Remove</button>` : '<span style="color:var(--text-muted);font-size:12px">Inactive</span>'}
      </td>
    </tr>`;
  }).join('');
}

function filterListings() {
  const q   = document.getElementById('listingSearch').value.toLowerCase();
  const cat = document.getElementById('listingCatFilter').value;
  const filtered = allListings.filter(l =>
    (l.title.toLowerCase().includes(q) || l.seller_name.toLowerCase().includes(q)) &&
    (!cat || l.category === cat)
  );
  renderListings(filtered);
}

// ── ORDERS ─────────────────────────────────────────────────
async function loadOrders() {
  const res = await fetch('/admin/api/orders');
  allOrders = await res.json();
  renderOrders(allOrders);
}

function renderOrders(orders) {
  const tbody = document.getElementById('ordersBody');
  if (!orders.length) {
    tbody.innerHTML = '<tr class="empty-row"><td colspan="8">No orders found</td></tr>';
    return;
  }
  tbody.innerHTML = orders.map(o => `
    <tr>
      <td style="color:var(--text-muted)">#${o.id}</td>
      <td><strong>${esc(o.title)}</strong></td>
      <td>${esc(o.buyer_name)}</td>
      <td style="color:var(--text-muted)">${esc(o.seller_name)}</td>
      <td style="color:var(--accent);font-weight:700">₹${o.price}</td>
      <td style="color:var(--text-muted);font-size:12px">${o.pickup_time ? fmtDate(o.pickup_time) : '—'}</td>
      <td><span class="badge badge-${o.status}">${o.status}</span></td>
      <td style="color:var(--text-muted);font-size:12px">${fmtDate(o.created_at)}</td>
    </tr>`).join('');
}

function filterOrders() {
  const status = document.getElementById('orderStatusFilter').value;
  renderOrders(status ? allOrders.filter(o => o.status === status) : allOrders);
}

// ── ANALYTICS ──────────────────────────────────────────────
async function loadAnalytics() {
  const [usersRes, listingsRes, ordersRes] = await Promise.all([
    fetch('/admin/api/users'),
    fetch('/admin/api/listings'),
    fetch('/admin/api/orders')
  ]);
  allUsers    = await usersRes.json();
  allListings = await listingsRes.json();
  allOrders   = await ordersRes.json();

  const totalGMV  = allOrders.reduce((s, o) => s + (o.price || 0), 0);
  const avgOrder  = allOrders.length ? (totalGMV / allOrders.length) : 0;
  const confirmed = allOrders.filter(o => o.status === 'confirmed').length;
  const convRate  = allListings.length ? ((allOrders.length / allListings.length) * 100).toFixed(0) : 0;

  document.getElementById('analyticsStats').innerHTML = `
    <div class="stat-card accent-card"><div class="stat-icon">💰</div><div class="stat-val">₹${totalGMV.toFixed(0)}</div><div class="stat-lbl">Total GMV</div></div>
    <div class="stat-card"><div class="stat-icon">📊</div><div class="stat-val">₹${avgOrder.toFixed(0)}</div><div class="stat-lbl">Avg Order Value</div></div>
    <div class="stat-card"><div class="stat-icon">✅</div><div class="stat-val">${confirmed}</div><div class="stat-lbl">Confirmed Orders</div></div>
    <div class="stat-card"><div class="stat-icon">🎯</div><div class="stat-val">${convRate}%</div><div class="stat-lbl">Conversion Rate</div></div>
  `;

  // Top sellers by GMV
  const sellerMap = {};
  allOrders.forEach(o => {
    if (!sellerMap[o.seller_name]) sellerMap[o.seller_name] = {gmv: 0, count: 0};
    sellerMap[o.seller_name].gmv   += o.price || 0;
    sellerMap[o.seller_name].count += 1;
  });
  const topSellers = Object.entries(sellerMap).sort((a,b) => b[1].gmv - a[1].gmv).slice(0, 5);
  document.getElementById('topSellers').innerHTML = topSellers.length
    ? topSellers.map(([name, data], i) => `
      <div class="seller-row">
        <div class="seller-rank">${i+1}</div>
        <div class="seller-info">
          <strong>${esc(name)}</strong>
          <small>${data.count} order${data.count !== 1 ? 's' : ''}</small>
        </div>
        <div class="seller-gmv">₹${data.gmv.toFixed(0)}</div>
      </div>`).join('')
    : '<p style="color:var(--text-muted);font-size:13px;padding:20px 0">No orders yet.</p>';

  // Popular categories
  const catCount = {};
  allListings.forEach(l => { catCount[l.category] = (catCount[l.category] || 0) + 1; });
  const maxCat = Math.max(...Object.values(catCount), 1);
  const catEmoji = {textbooks:'📚', lab:'🧪', food:'🍰', handmade:'🎨', other:'📦'};
  document.getElementById('popularCategories').innerHTML = Object.entries(catCount)
    .sort((a,b) => b[1]-a[1])
    .map(([cat, cnt]) => `
      <div class="cat-bar-row">
        <div class="cat-bar-label">
          <span>${catEmoji[cat]||'📦'} ${cat}</span>
          <span>${cnt} listing${cnt !== 1 ? 's' : ''}</span>
        </div>
        <div class="cat-bar-track">
          <div class="cat-bar-fill" style="width:${(cnt/maxCat*100).toFixed(0)}%"></div>
        </div>
      </div>`).join('') || '<p style="color:var(--text-muted);font-size:13px">No listings yet.</p>';

  // Orders timeline (last 7 days)
  const days = {};
  for (let i = 6; i >= 0; i--) {
    const d = new Date(); d.setDate(d.getDate() - i);
    days[d.toDateString()] = 0;
  }
  allOrders.forEach(o => {
    const d = new Date(o.created_at).toDateString();
    if (days[d] !== undefined) days[d]++;
  });
  const maxDay = Math.max(...Object.values(days), 1);
  document.getElementById('ordersTimeline').innerHTML = Object.entries(days).map(([day, cnt]) => `
    <div class="timeline-row">
      <div class="timeline-date">${new Date(day).toLocaleDateString('en-IN', {weekday:'short', month:'short', day:'numeric'})}</div>
      <div class="timeline-bar-wrap">
        <div class="timeline-bar">
          <div class="timeline-bar-fill" style="width:${(cnt/maxDay*100).toFixed(0)}%"></div>
        </div>
      </div>
      <div class="timeline-count">${cnt}</div>
    </div>`).join('');
}

// ── DELETE ACTIONS ─────────────────────────────────────────
function confirmDelete(type, id, name) {
  document.getElementById('confirmTitle').textContent = `Delete ${type === 'user' ? 'User' : 'Listing'}?`;
  document.getElementById('confirmMsg').textContent   = `Are you sure you want to delete "${name}"? This cannot be undone.`;
  document.getElementById('confirmBtn').onclick = () => doDelete(type, id);
  document.getElementById('confirmModal').classList.add('open');
}

async function doDelete(type, id) {
  closeConfirm();
  const url = type === 'user' ? `/admin/api/users/${id}` : `/admin/api/listings/${id}`;
  const res = await fetch(url, {method: 'DELETE'});
  const data = await res.json();
  if (data.success) {
    toast(`${type === 'user' ? 'User' : 'Listing'} deleted successfully`, 'success');
    type === 'user' ? loadUsers() : loadListings();
  } else {
    toast('Failed to delete', 'error');
  }
}

function closeConfirm() {
  document.getElementById('confirmModal').classList.remove('open');
}

// ── TOAST ──────────────────────────────────────────────────
function toast(msg, type = 'info') {
  const icons = {success: '✅', error: '❌', info: '💡'};
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── HELPERS ────────────────────────────────────────────────
function esc(str) {
  if (!str) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmtDate(d) {
  if (!d) return '—';
  return new Date(d).toLocaleDateString('en-IN', {day:'2-digit', month:'short', year:'numeric'});
}

function timeAgo(d) {
  const diff = Date.now() - new Date(d);
  const mins = Math.floor(diff / 60000);
  if (mins < 1)  return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24)  return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}
