// ── STATE ────────────────────────────────────────────────────
let currentUser = null;
let currentCategory = '';
let refreshInterval = null;

// ── INIT ─────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', async () => {
  await checkSession();
  fetchListings();
  startCountdowns();
});

// ── SESSION ──────────────────────────────────────────────────
async function checkSession() {
  const res = await fetch('/api/session');
  const data = await res.json();
  if (data.logged_in) {
    currentUser = data;
    showUserMenu(data.name);
    pollNotifications();
    refreshInterval = setInterval(pollNotifications, 30000);
  }
}

function showUserMenu(name) {
  document.getElementById('authBtns').style.display = 'none';
  document.getElementById('userMenu').style.display = 'flex';
  document.getElementById('userGreeting').textContent = `Hi, ${name.split(' ')[0]} 👋`;
  document.getElementById('notifBtn').style.display = 'block';
  document.getElementById('wishSection').style.display = 'block';
  loadWishlist();

  // Notif click
  document.getElementById('notifBtn').onclick = () => {
    openModal('dashModal');
    showDashTab('notifications', document.querySelector('.dash-tab:last-child'));
    loadDashboard();
  };
}

// ── AUTH ─────────────────────────────────────────────────────
async function register() {
  const name = document.getElementById('regName').value.trim();
  const email = document.getElementById('regEmail').value.trim();
  const password = document.getElementById('regPass').value;
  const is_business = document.getElementById('regBusiness').checked ? 1 : 0;
  if (!name || !email || !password) return showError('regError', 'Please fill all fields');

  const res = await fetch('/register', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name, email, password, is_business})
  });
  const data = await res.json();
  if (data.success) {
    closeModal('registerModal');
    toast('Account created! Please login.', 'success');
    openModal('loginModal');
  } else {
    showError('regError', data.error);
  }
}

async function login() {
  const email = document.getElementById('loginEmail').value.trim();
  const password = document.getElementById('loginPass').value;
  if (!email || !password) return showError('loginError', 'Please fill all fields');

  const res = await fetch('/login', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({email, password})
  });
  const data = await res.json();
  if (data.success) {
    closeModal('loginModal');
    currentUser = {name: data.name, is_business: data.is_business};
    showUserMenu(data.name);
    toast(`Welcome back, ${data.name.split(' ')[0]}! 🎉`, 'success');
    fetchListings();
  } else {
    showError('loginError', data.error);
  }
}

async function logout() {
  await fetch('/logout');
  currentUser = null;
  clearInterval(refreshInterval);
  document.getElementById('authBtns').style.display = 'flex';
  document.getElementById('userMenu').style.display = 'none';
  document.getElementById('notifBtn').style.display = 'none';
  document.getElementById('wishSection').style.display = 'none';
  toast('Logged out successfully', 'info');
}

// ── LISTINGS ─────────────────────────────────────────────────
async function fetchListings() {
  const search = document.getElementById('searchInput').value;
  const params = new URLSearchParams();
  if (currentCategory) params.set('category', currentCategory);
  if (search) params.set('search', search);

  const res = await fetch('/api/listings?' + params);
  const listings = await res.json();

  // Update stat
  document.getElementById('statListings').textContent = listings.length;

  const grid = document.getElementById('listingsGrid');
  if (listings.length === 0) {
    grid.innerHTML = `<div class="empty-state">
      <div class="empty-icon">🔍</div>
      <h3>No listings found</h3>
      <p>Be the first to list something in this category!</p>
    </div>`;
    return;
  }

  grid.innerHTML = listings.map(l => listingCard(l)).join('');
}

function listingCard(l) {
  const catClass = 'cat-' + l.category;
  const catEmoji = {textbooks:'📚', lab:'🧪', food:'🍰', handmade:'🎨', other:'📦'}[l.category] || '📦';
  const catLabel = {textbooks:'Textbooks', lab:'Lab Equipment', food:'Food & Bakes', handmade:'Handmade', other:'Other'}[l.category] || 'Other';
  const isMine = currentUser && l.seller_id === currentUser?.user_id;

  let expiryHtml = '';
  if (l.is_perishable && l.expires_at) {
    const diff = new Date(l.expires_at) - new Date();
    if (diff > 0) {
      const hrs = Math.floor(diff / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      expiryHtml = `<div class="expiry-countdown">⏱ Expires in ${hrs}h ${mins}m</div>`;
    }
  }

  const buyBtn = currentUser && !isMine
    ? `<button class="btn btn-primary small" onclick="openOrderModal(${l.id}, '${escHtml(l.title)}')">Buy Now</button>`
    : currentUser && isMine
    ? `<button class="btn btn-ghost small" onclick="deleteListing(${l.id})">Remove</button>`
    : `<button class="btn btn-ghost small" onclick="openModal('loginModal')">Login to Buy</button>`;

  return `
    <div class="listing-card" id="listing-${l.id}">
      <div class="listing-card-top">
        <span class="cat-badge ${catClass}">${catEmoji} ${catLabel}</span>
        ${l.is_perishable ? '<span class="perishable-tag">🌿 Perishable</span>' : ''}
      </div>
      <div class="listing-title">${escHtml(l.title)}</div>
      <div class="listing-desc">${escHtml(l.description || 'No description provided.')}</div>
      <div class="listing-meta">
        <div class="listing-price"><span>₹</span>${Number(l.price).toFixed(0)}</div>
        ${l.condition ? `<span class="condition-pill">${l.condition.replace('_', ' ')}</span>` : ''}
      </div>
      ${expiryHtml}
      <div class="listing-footer">
        <span class="seller-name">
          by ${escHtml(l.seller_name)}
          ${l.is_business ? '<span class="business-tag">🏪 Business</span>' : ''}
        </span>
        ${buyBtn}
      </div>
    </div>`;
}

function setCategory(btn, cat) {
  currentCategory = cat;
  document.querySelectorAll('.cat-tab').forEach(b => b.classList.remove('active'));
  btn.classList.add('active');
  fetchListings();
}

// ── CREATE LISTING ────────────────────────────────────────────
function togglePerishable() {
  const checked = document.getElementById('listPerishable').checked;
  document.getElementById('expiryGroup').style.display = checked ? 'block' : 'none';
}

async function createListing() {
  const title = document.getElementById('listTitle').value.trim();
  const category = document.getElementById('listCategory').value;
  const price = parseFloat(document.getElementById('listPrice').value);
  const description = document.getElementById('listDesc').value.trim();
  const condition = document.getElementById('listCondition').value;
  const is_perishable = document.getElementById('listPerishable').checked ? 1 : 0;
  const expiry_hours = document.getElementById('listExpiry').value;

  if (!title || !price) return showError('listError', 'Title and price are required');
  if (is_perishable && !expiry_hours) return showError('listError', 'Please enter expiry hours for perishable items');

  const res = await fetch('/api/listings', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({title, category, price, description, condition, is_perishable, expiry_hours})
  });
  const data = await res.json();
  if (data.success) {
    closeModal('listModal');
    toast('Listing published! Auto-matching buyers notified. 🔔', 'success');
    fetchListings();
    clearForm(['listTitle','listDesc','listPrice','listExpiry']);
  } else {
    showError('listError', data.error || 'Something went wrong');
  }
}

async function deleteListing(id) {
  if (!confirm('Remove this listing?')) return;
  await fetch(`/api/listings/${id}`, {method: 'DELETE'});
  toast('Listing removed', 'info');
  fetchListings();
}

// ── ORDERS ───────────────────────────────────────────────────
function openOrderModal(id, title) {
  document.getElementById('orderListingId').value = id;
  document.getElementById('orderItemName').textContent = title;
  // Set min datetime to now
  const now = new Date(Date.now() - new Date().getTimezoneOffset()*60000)
    .toISOString().slice(0,16);
  document.getElementById('orderPickup').min = now;
  openModal('orderModal');
}

async function placeOrder() {
  const listing_id = document.getElementById('orderListingId').value;
  const pickup_time = document.getElementById('orderPickup').value;

  const res = await fetch('/api/orders', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({listing_id: parseInt(listing_id), pickup_time: pickup_time || null})
  });
  const data = await res.json();
  if (data.success) {
    closeModal('orderModal');
    toast('Order placed! You\'ll get a reminder before pickup. ⏰', 'success');
  } else {
    showError('orderError', data.error);
  }
}

// ── WISHLIST ─────────────────────────────────────────────────
async function addWishlist() {
  const keyword = document.getElementById('wishKeyword').value.trim();
  const category = document.getElementById('wishCategory').value;
  const max_price = document.getElementById('wishMaxPrice').value;
  if (!keyword) return;

  await fetch('/api/wishlist', {
    method: 'POST', headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({keyword, category: category || null, max_price: max_price ? parseFloat(max_price) : null})
  });
  closeModal('wishlistModal');
  toast('Added to wishlist! You\'ll be auto-notified when listed. 🔔', 'success');
  loadWishlist();
  clearForm(['wishKeyword','wishMaxPrice']);
}

async function loadWishlist() {
  const res = await fetch('/api/wishlist');
  const items = await res.json();
  const grid = document.getElementById('wishlistGrid');
  if (items.length === 0) {
    grid.innerHTML = '<p style="color:var(--text-muted);font-size:14px">No wishlist items yet. Add items to get auto-notified!</p>';
    return;
  }
  grid.innerHTML = items.map(w => `
    <div class="wish-card">
      <div class="wish-info">
        <strong>${escHtml(w.keyword)}</strong>
        <small>
          ${w.category ? '📁 ' + w.category : 'Any category'}
          ${w.max_price ? ' · Max ₹' + w.max_price : ''}
        </small>
      </div>
      <button class="wish-del" onclick="deleteWishlist(${w.id})">🗑️</button>
    </div>`).join('');
}

async function deleteWishlist(id) {
  await fetch(`/api/wishlist/${id}`, {method: 'DELETE'});
  loadWishlist();
}

// ── DASHBOARD ────────────────────────────────────────────────
function showDashTab(tab, btn) {
  document.querySelectorAll('.dash-content').forEach(el => el.style.display = 'none');
  document.querySelectorAll('.dash-tab').forEach(el => el.classList.remove('active'));
  document.getElementById(tab).style.display = 'block';
  btn.classList.add('active');
}

async function loadDashboard() {
  // My orders
  const ordRes = await fetch('/api/orders');
  const orders = await ordRes.json();
  document.getElementById('myOrders').innerHTML = orders.length
    ? orders.map(o => `
      <div class="order-row">
        <div class="order-info">
          <strong>${escHtml(o.title)}</strong>
          <small>₹${o.price} · Seller: ${escHtml(o.seller_name)} · ${o.pickup_time ? '📅 ' + fmtDate(o.pickup_time) : 'No pickup time set'}</small>
        </div>
        <span class="status-pill status-${o.status}">${o.status}</span>
      </div>`).join('')
    : '<p style="color:var(--text-muted);font-size:14px;padding:20px 0">No orders yet.</p>';

  // Seller orders
  const selRes = await fetch('/api/seller/orders');
  const selOrders = await selRes.json();
  document.getElementById('sellerOrders').innerHTML = selOrders.length
    ? selOrders.map(o => `
      <div class="order-row">
        <div class="order-info">
          <strong>${escHtml(o.title)}</strong>
          <small>Buyer: ${escHtml(o.buyer_name)} · ${o.pickup_time ? '📅 ' + fmtDate(o.pickup_time) : 'No time set'}</small>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span class="status-pill status-${o.status}">${o.status}</span>
          ${o.status === 'pending' ? `<button class="btn btn-green small" onclick="confirmOrder(${o.id})">Confirm</button>` : ''}
        </div>
      </div>`).join('')
    : '<p style="color:var(--text-muted);font-size:14px;padding:20px 0">No incoming orders yet.</p>';

  // Notifications
  const notifRes = await fetch('/api/notifications');
  const notifs = await notifRes.json();
  fetch('/api/notifications/read', {method:'POST'});
  document.getElementById('notifBadge').style.display = 'none';
  document.getElementById('notifications').innerHTML = notifs.length
    ? notifs.map(n => `
      <div class="notif-row type-${n.type} ${n.is_read ? '' : 'unread'}">
        ${n.message}
        <div class="notif-time">${timeAgo(n.created_at)}</div>
      </div>`).join('')
    : '<p style="color:var(--text-muted);font-size:14px;padding:20px 0">No notifications yet.</p>';
}

async function confirmOrder(id) {
  await fetch(`/api/orders/${id}/confirm`, {method:'POST'});
  toast('Order confirmed! Buyer has been notified. ✅', 'success');
  loadDashboard();
}

// ── NOTIFICATIONS POLLING ─────────────────────────────────────
async function pollNotifications() {
  if (!currentUser) return;
  const res = await fetch('/api/notifications');
  const notifs = await res.json();
  const unread = notifs.filter(n => !n.is_read).length;
  const badge = document.getElementById('notifBadge');
  if (unread > 0) {
    badge.style.display = 'flex';
    badge.textContent = unread;
  } else {
    badge.style.display = 'none';
  }
}

// ── COUNTDOWNS ───────────────────────────────────────────────
function startCountdowns() {
  setInterval(() => {
    document.querySelectorAll('.expiry-countdown').forEach(el => {
      // Refresh expiry display
    });
  }, 60000);
}

// ── MODALS ───────────────────────────────────────────────────
function openModal(id) {
  document.getElementById(id).classList.add('open');
  if (id === 'dashModal') loadDashboard();
  document.getElementById(id).addEventListener('click', function handler(e) {
    if (e.target === this) { closeModal(id); this.removeEventListener('click', handler); }
  });
}

function closeModal(id) {
  document.getElementById(id).classList.remove('open');
}

function switchModal(from, to) {
  closeModal(from);
  openModal(to);
}

// ── TOAST ─────────────────────────────────────────────────────
function toast(msg, type = 'info') {
  const icons = {success: '✅', error: '❌', info: '💡'};
  const el = document.createElement('div');
  el.className = `toast ${type}`;
  el.innerHTML = `<span>${icons[type]}</span><span>${msg}</span>`;
  document.getElementById('toastContainer').appendChild(el);
  setTimeout(() => el.remove(), 4000);
}

// ── HELPERS ───────────────────────────────────────────────────
function showError(id, msg) {
  document.getElementById(id).textContent = msg;
}

function clearForm(ids) {
  ids.forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
}

function escHtml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g,'&amp;').replace(/</g,'&lt;')
    .replace(/>/g,'&gt;').replace(/"/g,'&quot;');
}

function fmtDate(d) {
  return new Date(d).toLocaleString('en-IN', {dateStyle:'medium', timeStyle:'short'});
}

function timeAgo(d) {
  const diff = Date.now() - new Date(d);
  const mins = Math.floor(diff/60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins/60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs/24)}d ago`;
}
