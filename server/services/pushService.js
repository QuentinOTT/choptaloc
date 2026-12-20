const crypto = require('crypto');
const pool = require('../config/database');

let webpushModule = null;
let vapidInitialized = false;
let cachedPublicKey = null;
let vapidInitPromise = null;

async function getWebPush() {
  if (!webpushModule) {
    const mod = await import('web-push');
    webpushModule = mod.default || mod;
  }
  return webpushModule;
}

function hashEndpoint(endpoint) {
  return crypto.createHash('sha256').update(endpoint).digest('hex');
}

async function ensureVapidInitialized() {
  if (vapidInitialized && cachedPublicKey) {
    return cachedPublicKey;
  }
  if (vapidInitPromise) {
    return vapidInitPromise;
  }

  vapidInitPromise = (async () => {
    const webpush = await getWebPush();
    const subject = process.env.VAPID_SUBJECT || 'mailto:contact@choptaloc.fr';
    let publicKey = process.env.VAPID_PUBLIC_KEY;
    let privateKey = process.env.VAPID_PRIVATE_KEY;

    if (!publicKey || !privateKey) {
      const [rows] = await pool.query(
        "SELECT key_name, value FROM settings WHERE key_name IN ('vapid_public_key', 'vapid_private_key')"
      );
      const map = Object.fromEntries(rows.map((r) => [r.key_name, r.value]));
      publicKey = map.vapid_public_key;
      privateKey = map.vapid_private_key;

      if (!publicKey || !privateKey) {
        const generated = webpush.generateVAPIDKeys();
        publicKey = generated.publicKey;
        privateKey = generated.privateKey;

        await pool.query(
          `INSERT INTO settings (key_name, value, description)
           VALUES ('vapid_public_key', ?, 'Clé publique VAPID pour les notifications Web Push'),
                  ('vapid_private_key', ?, 'Clé privée VAPID pour les notifications Web Push')
           ON DUPLICATE KEY UPDATE value = VALUES(value)`,
          [publicKey, privateKey]
        );
        console.log('✅ Clés VAPID Web Push générées et enregistrées en base');
      }
    }

    webpush.setVapidDetails(subject, publicKey, privateKey);
    cachedPublicKey = publicKey;
    vapidInitialized = true;
    return publicKey;
  })().finally(() => {
    vapidInitPromise = null;
  });

  return vapidInitPromise;
}

async function getAdminUser(userId) {
  if (!userId) return null;
  const [rows] = await pool.query(
    'SELECT id, email, first_name, last_name, role FROM users WHERE id = ?',
    [userId]
  );
  if (rows.length === 0 || rows[0].role !== 'admin') {
    return null;
  }
  return rows[0];
}

async function saveSubscription(userId, subscription, userAgent = '') {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;

  if (!endpoint || !p256dh || !auth) {
    throw new Error('Abonnement push invalide (endpoint ou clés manquantes)');
  }

  const endpointHash = hashEndpoint(endpoint);
  await pool.query(
    `INSERT INTO push_subscriptions (user_id, endpoint, endpoint_hash, p256dh, auth, user_agent)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE
       user_id = VALUES(user_id),
       endpoint = VALUES(endpoint),
       p256dh = VALUES(p256dh),
       auth = VALUES(auth),
       user_agent = VALUES(user_agent),
       updated_at = CURRENT_TIMESTAMP`,
    [userId, endpoint, endpointHash, p256dh, auth, (userAgent || '').slice(0, 255)]
  );
}

async function removeSubscription(endpoint, userId) {
  if (endpoint) {
    const endpointHash = hashEndpoint(endpoint);
    if (userId) {
      await pool.query(
        'DELETE FROM push_subscriptions WHERE endpoint_hash = ? AND user_id = ?',
        [endpointHash, userId]
      );
    } else {
      await pool.query('DELETE FROM push_subscriptions WHERE endpoint_hash = ?', [endpointHash]);
    }
  } else if (userId) {
    await pool.query('DELETE FROM push_subscriptions WHERE user_id = ?', [userId]);
  }
}

async function getAdminSubscriptionStatus(userId, endpoint) {
  const [countRows] = await pool.query(
    'SELECT COUNT(*) as total FROM push_subscriptions WHERE user_id = ?',
    [userId]
  );
  const totalDevices = Number(countRows[0]?.total || 0);

  let currentDeviceSubscribed = false;
  if (endpoint) {
    const endpointHash = hashEndpoint(endpoint);
    const [deviceRows] = await pool.query(
      'SELECT id FROM push_subscriptions WHERE user_id = ? AND endpoint_hash = ?',
      [userId, endpointHash]
    );
    currentDeviceSubscribed = deviceRows.length > 0;
  }

  return { totalDevices, currentDeviceSubscribed };
}

async function sendToSubscription(sub, payload) {
  await ensureVapidInitialized();
  const webpush = await getWebPush();

  try {
    await webpush.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: {
          p256dh: sub.p256dh,
          auth: sub.auth,
        },
      },
      JSON.stringify(payload),
      {
        TTL: 86400,
        urgency: 'high',
      }
    );
    return { ok: true };
  } catch (err) {
    const statusCode = err?.statusCode;
    if (statusCode === 404 || statusCode === 410) {
      await pool.query('DELETE FROM push_subscriptions WHERE id = ?', [sub.id]);
      console.log(`🧹 Abonnement push expiré supprimé (#${sub.id})`);
    } else {
      console.error(`❌ Erreur envoi Web Push (#${sub.id}):`, err.message || err);
    }
    return { ok: false, statusCode, error: err.message };
  }
}

function formatShortDate(dateStr) {
  if (!dateStr) return '';
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit' });
}

async function notifyAdminsNewBooking({ bookingId, carName, clientName, startDate, endDate, totalPrice }) {
  try {
    const [subscriptions] = await pool.query(`
      SELECT ps.id, ps.endpoint, ps.p256dh, ps.auth
      FROM push_subscriptions ps
      INNER JOIN users u ON ps.user_id = u.id
      WHERE u.role = 'admin'
    `);

    if (subscriptions.length === 0) {
      return { sent: 0 };
    }

    const dateRange = startDate && endDate
      ? ` (${formatShortDate(startDate)} → ${formatShortDate(endDate)})`
      : '';
    const priceLabel = totalPrice ? ` • ${totalPrice}€` : '';
    const vehicleLabel = carName || 'Véhicule';
    const customerLabel = clientName || 'Un client';

    const payload = {
      title: 'Nouvelle demande de réservation',
      body: `${customerLabel} • ${vehicleLabel}${dateRange}${priceLabel}`,
      icon: '/icon-192.png',
      badge: '/icon-192.png',
      tag: `booking-${bookingId || Date.now()}`,
      url: '/admin',
      bookingId: bookingId || null,
    };

    const results = await Promise.all(subscriptions.map((sub) => sendToSubscription(sub, payload)));
    const sent = results.filter((r) => r.ok).length;
    console.log(`🔔 Notification push envoyée à ${sent}/${subscriptions.length} appareil(s) admin pour la réservation #${bookingId}`);
    return { sent, total: subscriptions.length };
  } catch (err) {
    console.error('❌ Erreur notifyAdminsNewBooking:', err.message || err);
    return { sent: 0, error: err.message };
  }
}

async function sendTestNotificationToAdmin(userId) {
  const [subscriptions] = await pool.query(
    'SELECT id, endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = ?',
    [userId]
  );

  if (subscriptions.length === 0) {
    return { sent: 0, total: 0 };
  }

  const payload = {
    title: 'ChopTaLoc • Notifications actives',
    body: 'Vous recevrez une notification instantanée à chaque nouvelle demande de réservation.',
    icon: '/icon-192.png',
    badge: '/icon-192.png',
    tag: 'choptaloc-admin-test',
    url: '/admin',
  };

  const results = await Promise.all(subscriptions.map((sub) => sendToSubscription(sub, payload)));
  const sent = results.filter((r) => r.ok).length;
  return { sent, total: subscriptions.length };
}

module.exports = {
  ensureVapidInitialized,
  getAdminUser,
  saveSubscription,
  removeSubscription,
  getAdminSubscriptionStatus,
  notifyAdminsNewBooking,
  sendTestNotificationToAdmin,
};
