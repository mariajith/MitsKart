from flask import Flask, render_template, request, jsonify, session, redirect, url_for
import sqlite3
import hashlib
import threading
import time
from datetime import datetime, timedelta

app = Flask(__name__)
app.secret_key = 'mitskart_secret_2024'

DB = 'mitskart.db'

# ─── DB INIT ──────────────────────────────────────────────────────────────────

def get_db():
    conn = sqlite3.connect(DB)
    conn.row_factory = sqlite3.Row
    return conn

def init_db():
    conn = get_db()
    c = conn.cursor()
    c.executescript('''
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            is_business INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        );

        CREATE TABLE IF NOT EXISTS listings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            seller_id INTEGER NOT NULL,
            title TEXT NOT NULL,
            description TEXT,
            category TEXT NOT NULL,
            price REAL NOT NULL,
            condition TEXT,
            is_perishable INTEGER DEFAULT 0,
            expiry_hours INTEGER,
            expires_at TEXT,
            is_active INTEGER DEFAULT 1,
            image_url TEXT,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(seller_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS wishlists (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            keyword TEXT NOT NULL,
            category TEXT,
            max_price REAL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        );

        CREATE TABLE IF NOT EXISTS orders (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            buyer_id INTEGER NOT NULL,
            listing_id INTEGER NOT NULL,
            quantity INTEGER DEFAULT 1,
            pickup_time TEXT,
            status TEXT DEFAULT 'pending',
            reminder_sent INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(buyer_id) REFERENCES users(id),
            FOREIGN KEY(listing_id) REFERENCES listings(id)
        );

        CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id INTEGER NOT NULL,
            message TEXT NOT NULL,
            type TEXT DEFAULT 'info',
            is_read INTEGER DEFAULT 0,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY(user_id) REFERENCES users(id)
        );
    ''')
    conn.commit()
    conn.close()

# ─── AUTOMATION JOBS ──────────────────────────────────────────────────────────

def auto_expire_perishable_listings():
    """Auto-expire perishable listings past their expiry time."""
    conn = get_db()
    now = datetime.now().isoformat()
    expired = conn.execute(
        'SELECT id, seller_id, title FROM listings WHERE is_perishable=1 AND is_active=1 AND expires_at < ?',
        (now,)
    ).fetchall()
    for listing in expired:
        conn.execute('UPDATE listings SET is_active=0 WHERE id=?', (listing['id'],))
        conn.execute(
            'INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)',
            (listing['seller_id'], f'Your listing "{listing["title"]}" has expired and been auto-removed.', 'warning')
        )
    conn.commit()
    conn.close()

def send_order_reminders():
    """Send reminders for orders with pickup time within 2 hours."""
    conn = get_db()
    now = datetime.now()
    reminder_window = (now + timedelta(hours=2)).isoformat()
    orders = conn.execute('''
        SELECT o.id, o.buyer_id, o.pickup_time, l.title, l.seller_id
        FROM orders o JOIN listings l ON o.listing_id = l.id
        WHERE o.status='confirmed' AND o.reminder_sent=0
        AND o.pickup_time IS NOT NULL AND o.pickup_time <= ?
    ''', (reminder_window,)).fetchall()
    for order in orders:
        conn.execute(
            'INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)',
            (order['buyer_id'], f'Reminder: Pick up "{order["title"]}" soon! Your pickup time is approaching.', 'reminder')
        )
        conn.execute(
            'INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)',
            (order['seller_id'], f'Reminder: A buyer is picking up "{order["title"]}" soon. Please be ready!', 'reminder')
        )
        conn.execute('UPDATE orders SET reminder_sent=1 WHERE id=?', (order['id'],))
    conn.commit()
    conn.close()

def background_scheduler():
    """Background thread that runs automation jobs on intervals."""
    last_expire = 0
    last_reminder = 0
    while True:
        now = time.time()
        if now - last_expire >= 1800:   # every 30 minutes
            try: auto_expire_perishable_listings()
            except Exception as e: print(f'[AutoExpire Error] {e}')
            last_expire = now
        if now - last_reminder >= 900:  # every 15 minutes
            try: send_order_reminders()
            except Exception as e: print(f'[Reminder Error] {e}')
            last_reminder = now
        time.sleep(60)

def auto_match_buyers(listing_id):
    """Notify wishlist users when a matching listing is created."""
    conn = get_db()
    listing = conn.execute('SELECT * FROM listings WHERE id=?', (listing_id,)).fetchone()
    if not listing:
        conn.close()
        return
    wishlists = conn.execute('SELECT * FROM wishlists').fetchall()
    notified = set()
    for w in wishlists:
        if w['user_id'] == listing['seller_id']:
            continue
        keyword_match = w['keyword'].lower() in listing['title'].lower() or w['keyword'].lower() in (listing['description'] or '').lower()
        category_match = not w['category'] or w['category'] == listing['category']
        price_match = not w['max_price'] or listing['price'] <= w['max_price']
        if keyword_match and category_match and price_match and w['user_id'] not in notified:
            conn.execute(
                'INSERT INTO notifications (user_id, message, type) VALUES (?, ?, ?)',
                (w['user_id'], f'New match for your wishlist! "{listing["title"]}" is now available for ₹{listing["price"]:.0f}.', 'match')
            )
            notified.add(w['user_id'])
    conn.commit()
    conn.close()

# ─── AUTH ROUTES ──────────────────────────────────────────────────────────────

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/register', methods=['POST'])
def register():
    data = request.json
    pw = hashlib.sha256(data['password'].encode()).hexdigest()
    try:
        conn = get_db()
        conn.execute('INSERT INTO users (name, email, password, is_business) VALUES (?,?,?,?)',
                     (data['name'], data['email'], pw, data.get('is_business', 0)))
        conn.commit()
        conn.close()
        return jsonify({'success': True})
    except sqlite3.IntegrityError:
        return jsonify({'success': False, 'error': 'Email already registered'})

@app.route('/login', methods=['POST'])
def login():
    data = request.json
    pw = hashlib.sha256(data['password'].encode()).hexdigest()
    conn = get_db()
    user = conn.execute('SELECT * FROM users WHERE email=? AND password=?', (data['email'], pw)).fetchone()
    conn.close()
    if user:
        session['user_id'] = user['id']
        session['user_name'] = user['name']
        session['is_business'] = user['is_business']
        return jsonify({'success': True, 'name': user['name'], 'is_business': user['is_business']})
    return jsonify({'success': False, 'error': 'Invalid credentials'})

@app.route('/logout')
def logout():
    session.clear()
    return redirect('/')

# ─── LISTING ROUTES ───────────────────────────────────────────────────────────

@app.route('/api/listings', methods=['GET'])
def get_listings():
    category = request.args.get('category', '')
    search = request.args.get('search', '')
    conn = get_db()
    query = '''SELECT l.*, u.name as seller_name, u.is_business,
               CASE WHEN EXISTS (SELECT 1 FROM orders o WHERE o.listing_id = l.id) THEN 1 ELSE 0 END as is_sold
               FROM listings l JOIN users u ON l.seller_id = u.id
               WHERE l.is_active=1'''
    params = []
    if category:
        query += ' AND l.category=?'
        params.append(category)
    if search:
        query += ' AND (l.title LIKE ? OR l.description LIKE ?)'
        params += [f'%{search}%', f'%{search}%']
    query += ' ORDER BY l.created_at DESC'
    listings = [dict(r) for r in conn.execute(query, params).fetchall()]
    conn.close()
    return jsonify(listings)

@app.route('/api/listings', methods=['POST'])
def create_listing():
    if 'user_id' not in session:
        return jsonify({'success': False, 'error': 'Not logged in'})
    data = request.json
    expires_at = None
    if data.get('is_perishable') and data.get('expiry_hours'):
        expires_at = (datetime.now() + timedelta(hours=int(data['expiry_hours']))).isoformat()
    conn = get_db()
    cur = conn.execute('''INSERT INTO listings 
        (seller_id, title, description, category, price, condition, is_perishable, expiry_hours, expires_at)
        VALUES (?,?,?,?,?,?,?,?,?)''',
        (session['user_id'], data['title'], data.get('description',''), data['category'],
         data['price'], data.get('condition',''), data.get('is_perishable',0),
         data.get('expiry_hours'), expires_at))
    listing_id = cur.lastrowid
    conn.commit()
    conn.close()
    auto_match_buyers(listing_id)
    return jsonify({'success': True, 'id': listing_id})

@app.route('/api/listings/<int:lid>', methods=['DELETE'])
def delete_listing(lid):
    if 'user_id' not in session:
        return jsonify({'success': False})
    conn = get_db()
    conn.execute('UPDATE listings SET is_active=0 WHERE id=? AND seller_id=?', (lid, session['user_id']))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

# ─── ORDER ROUTES ─────────────────────────────────────────────────────────────

@app.route('/api/orders', methods=['POST'])
def place_order():
    if 'user_id' not in session:
        return jsonify({'success': False, 'error': 'Not logged in'})
    data = request.json
    conn = get_db()
    listing = conn.execute('SELECT * FROM listings WHERE id=? AND is_active=1', (data['listing_id'],)).fetchone()
    if not listing:
        conn.close()
        return jsonify({'success': False, 'error': 'Listing not available'})
    if listing['seller_id'] == session['user_id']:
        conn.close()
        return jsonify({'success': False, 'error': 'Cannot buy your own listing'})
    conn.execute('INSERT INTO orders (buyer_id, listing_id, pickup_time) VALUES (?,?,?)',
                 (session['user_id'], data['listing_id'], data.get('pickup_time')))
    conn.execute('INSERT INTO notifications (user_id, message, type) VALUES (?,?,?)',
                 (listing['seller_id'], f'New order received for "{listing["title"]}"! Please confirm.', 'order'))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/orders', methods=['GET'])
def get_orders():
    if 'user_id' not in session:
        return jsonify([])
    conn = get_db()
    orders = conn.execute('''
        SELECT o.*, l.title, l.price, l.category, u.name as seller_name
        FROM orders o JOIN listings l ON o.listing_id=l.id JOIN users u ON l.seller_id=u.id
        WHERE o.buyer_id=? ORDER BY o.created_at DESC
    ''', (session['user_id'],)).fetchall()
    conn.close()
    return jsonify([dict(o) for o in orders])

@app.route('/api/orders/<int:oid>/confirm', methods=['POST'])
def confirm_order(oid):
    if 'user_id' not in session:
        return jsonify({'success': False})
    conn = get_db()
    order = conn.execute('''SELECT o.*, l.seller_id, l.title, o.buyer_id FROM orders o 
                            JOIN listings l ON o.listing_id=l.id WHERE o.id=?''', (oid,)).fetchone()
    if order and order['seller_id'] == session['user_id']:
        conn.execute("UPDATE orders SET status='confirmed' WHERE id=?", (oid,))
        conn.execute('INSERT INTO notifications (user_id, message, type) VALUES (?,?,?)',
                     (order['buyer_id'], f'Your order for "{order["title"]}" has been confirmed!', 'success'))
        conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/seller/orders', methods=['GET'])
def get_seller_orders():
    if 'user_id' not in session:
        return jsonify([])
    conn = get_db()
    orders = conn.execute('''
        SELECT o.*, l.title, l.price, u.name as buyer_name, u.email as buyer_email
        FROM orders o JOIN listings l ON o.listing_id=l.id JOIN users u ON o.buyer_id=u.id
        WHERE l.seller_id=? ORDER BY o.created_at DESC
    ''', (session['user_id'],)).fetchall()
    conn.close()
    return jsonify([dict(o) for o in orders])

# ─── WISHLIST & NOTIFICATIONS ─────────────────────────────────────────────────

@app.route('/api/wishlist', methods=['POST'])
def add_wishlist():
    if 'user_id' not in session:
        return jsonify({'success': False})
    data = request.json
    conn = get_db()
    conn.execute('INSERT INTO wishlists (user_id, keyword, category, max_price) VALUES (?,?,?,?)',
                 (session['user_id'], data['keyword'], data.get('category'), data.get('max_price')))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/wishlist', methods=['GET'])
def get_wishlist():
    if 'user_id' not in session:
        return jsonify([])
    conn = get_db()
    items = conn.execute('SELECT * FROM wishlists WHERE user_id=? ORDER BY created_at DESC', (session['user_id'],)).fetchall()
    conn.close()
    return jsonify([dict(i) for i in items])

@app.route('/api/wishlist/<int:wid>', methods=['DELETE'])
def delete_wishlist(wid):
    if 'user_id' not in session:
        return jsonify({'success': False})
    conn = get_db()
    conn.execute('DELETE FROM wishlists WHERE id=? AND user_id=?', (wid, session['user_id']))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/notifications', methods=['GET'])
def get_notifications():
    if 'user_id' not in session:
        return jsonify([])
    conn = get_db()
    notifs = conn.execute('SELECT * FROM notifications WHERE user_id=? ORDER BY created_at DESC LIMIT 20', (session['user_id'],)).fetchall()
    conn.close()
    return jsonify([dict(n) for n in notifs])

@app.route('/api/notifications/read', methods=['POST'])
def mark_read():
    if 'user_id' not in session:
        return jsonify({'success': False})
    conn = get_db()
    conn.execute('UPDATE notifications SET is_read=1 WHERE user_id=?', (session['user_id'],))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/api/session')
def get_session():
    if 'user_id' in session:
        return jsonify({'logged_in': True, 'name': session['user_name'], 
                       'user_id': session['user_id'], 'is_business': session.get('is_business', 0)})
    return jsonify({'logged_in': False})

# ─── ADMIN ROUTES ─────────────────────────────────────────────────────────────

@app.route('/admin')
def admin_portal():
    return render_template('admin.html')

@app.route('/admin/api/users', methods=['GET'])
def admin_get_users():
    conn = get_db()
    users = conn.execute('''
        SELECT u.*,
            (SELECT COUNT(*) FROM listings WHERE seller_id = u.id) as listing_count,
            (SELECT COUNT(*) FROM orders WHERE buyer_id = u.id) as order_count
        FROM users u ORDER BY u.created_at DESC
    ''').fetchall()
    conn.close()
    result = []
    for u in users:
        d = dict(u)
        d.pop('password', None)
        result.append(d)
    return jsonify(result)

@app.route('/admin/api/users/<int:uid>', methods=['DELETE'])
def admin_delete_user(uid):
    conn = get_db()
    conn.execute('DELETE FROM notifications WHERE user_id=?', (uid,))
    conn.execute('DELETE FROM wishlists WHERE user_id=?', (uid,))
    conn.execute('DELETE FROM orders WHERE buyer_id=?', (uid,))
    conn.execute('UPDATE listings SET is_active=0 WHERE seller_id=?', (uid,))
    conn.execute('DELETE FROM users WHERE id=?', (uid,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/admin/api/listings', methods=['GET'])
def admin_get_listings():
    conn = get_db()
    listings = conn.execute('''
        SELECT l.*, u.name as seller_name,
        CASE WHEN EXISTS (SELECT 1 FROM orders o WHERE o.listing_id = l.id) THEN 1 ELSE 0 END as is_sold
        FROM listings l JOIN users u ON l.seller_id = u.id
        ORDER BY l.created_at DESC
    ''').fetchall()
    conn.close()
    return jsonify([dict(l) for l in listings])

@app.route('/admin/api/listings/<int:lid>', methods=['DELETE'])
def admin_delete_listing(lid):
    conn = get_db()
    conn.execute('UPDATE listings SET is_active=0 WHERE id=?', (lid,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})

@app.route('/admin/api/orders', methods=['GET'])
def admin_get_orders():
    conn = get_db()
    orders = conn.execute('''
        SELECT o.*, l.title, l.price, l.category,
               buyer.name as buyer_name,
               seller.name as seller_name
        FROM orders o
        JOIN listings l ON o.listing_id = l.id
        JOIN users buyer ON o.buyer_id = buyer.id
        JOIN users seller ON l.seller_id = seller.id
        ORDER BY o.created_at DESC
    ''').fetchall()
    conn.close()
    return jsonify([dict(o) for o in orders])

if __name__ == '__main__':
    init_db()
    t = threading.Thread(target=background_scheduler, daemon=True)
    t.start()
    print('🤖 Automation scheduler started (expire check: 30min, reminders: 15min)')
    app.run(debug=True, port=5000)
