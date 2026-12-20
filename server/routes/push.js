const express = require('express');
const router = express.Router();
const {
  ensureVapidInitialized,
  getAdminUser,
  saveSubscription,
  removeSubscription,
  getAdminSubscriptionStatus,
  sendTestNotificationToAdmin,
} = require('../services/pushService');

// Récupérer la clé publique VAPID
router.get('/vapid-public-key', async (req, res) => {
  try {
    const publicKey = await ensureVapidInitialized();
    res.json({ publicKey });
  } catch (error) {
    console.error('Erreur récupération clé VAPID:', error);
    res.status(500).json({ error: 'Impossible d\'initialiser les notifications push' });
  }
});

// Vérifier le statut d'abonnement d'un administrateur
router.get('/status', async (req, res) => {
  try {
    const { userId, endpoint } = req.query;
    const admin = await getAdminUser(userId);
    if (!admin) {
      return res.status(403).json({ error: 'Réservé aux administrateurs' });
    }

    const status = await getAdminSubscriptionStatus(admin.id, endpoint);
    res.json({ success: true, ...status });
  } catch (error) {
    console.error('Erreur statut push:', error);
    res.status(500).json({ error: 'Erreur lors de la vérification du statut push' });
  }
});

// Enregistrer un abonnement push pour un administrateur
router.post('/subscribe', async (req, res) => {
  try {
    const { userId, subscription } = req.body;
    const admin = await getAdminUser(userId);
    if (!admin) {
      return res.status(403).json({ error: 'Seuls les administrateurs peuvent activer ces notifications' });
    }

    await saveSubscription(admin.id, subscription, req.headers['user-agent'] || '');
    res.status(201).json({ success: true });
  } catch (error) {
    console.error('Erreur enregistrement push:', error);
    res.status(400).json({ error: error.message || 'Erreur lors de l\'activation des notifications' });
  }
});

// Supprimer un abonnement push
router.post('/unsubscribe', async (req, res) => {
  try {
    const { userId, endpoint } = req.body;
    const admin = await getAdminUser(userId);
    if (!admin) {
      return res.status(403).json({ error: 'Réservé aux administrateurs' });
    }

    await removeSubscription(endpoint, admin.id);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur désabonnement push:', error);
    res.status(500).json({ error: 'Erreur lors de la désactivation des notifications' });
  }
});

// Envoyer une notification test à l'administrateur
router.post('/test', async (req, res) => {
  try {
    const { userId } = req.body;
    const admin = await getAdminUser(userId);
    if (!admin) {
      return res.status(403).json({ error: 'Réservé aux administrateurs' });
    }

    const result = await sendTestNotificationToAdmin(admin.id);
    if (result.total === 0) {
      return res.status(404).json({ error: 'Aucun appareil abonné trouvé pour ce compte' });
    }

    res.json({ success: true, ...result });
  } catch (error) {
    console.error('Erreur envoi notification test:', error);
    res.status(500).json({ error: 'Erreur lors de l\'envoi de la notification test' });
  }
});

module.exports = router;
