# 🛒 MitsKart — Campus Marketplace

A campus buy-sell platform with **3 built-in automation features**:
- 🔔 **Auto-Matching** — Notifies wishlist users when a matching item is listed
- ⏰ **Order Reminders** — Automated alerts 2 hours before pickup
- 🗑️ **Auto-Expiry** — Perishable listings auto-removed when expired

---

## 📁 Project Structure

```
mitskart/
├── app.py                  # Flask backend + automation jobs
├── requirements.txt        # Python dependencies
├── mitskart.db             # SQLite DB (auto-created on first run)
├── templates/
│   └── index.html          # Main HTML page
└── static/
    ├── css/
    │   └── style.css       # All styling
    └── js/
        └── app.js          # Frontend logic
```

---

## 🚀 Setup & Run

```bash
# 1. Install dependencies
pip install -r requirements.txt

# 2. Run the app
python app.py

# 3. Open browser
http://localhost:5000
```

---

## 🔧 Key Features

### Automation 1 — Auto-Matching Buyers to Sellers
When a seller creates a listing, the system:
1. Checks all saved wishlists for keyword, category, and price matches
2. Instantly creates in-app notifications for matching buyers
3. No manual coordination needed!

### Automation 2 — Order Reminders
A background job runs every 15 minutes:
1. Finds confirmed orders with pickup time within 2 hours
2. Sends notification to BOTH buyer and seller
3. Reminder is sent only once per order

### Automation 3 — Auto-Expiry for Perishables
A background job runs every 30 minutes:
1. Finds active perishable listings past their expiry time
2. Marks them as inactive automatically
3. Notifies the seller that their listing has been removed

---

## 📊 Database Tables

| Table | Purpose |
|-------|---------|
| users | Registered users (students/businesses) |
| listings | All item listings |
| wishlists | Buyer wishlist keywords for auto-matching |
| orders | Placed orders with pickup times |
| notifications | In-app notifications for all automation events |

---

## 🎯 Demo Flow for Hackathon

1. Register as User A (buyer)
2. Add "Engineering Maths" to wishlist
3. Register as User B (seller)
4. Create listing titled "Engineering Maths Book"
5. Log back in as User A → See auto-match notification 🔔
6. Place order with a pickup time
7. Seller confirms order → Both get notified
