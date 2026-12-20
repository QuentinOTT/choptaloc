const express = require('express');
const cors = require('cors');
require('dotenv').config();

const app = express();
const PORT = process.env.PORT || 3000;
const pool = require('./config/database');

// Migration automatique de la base de données
async function runMigrations() {
  try {
    const [columns] = await pool.query('SHOW COLUMNS FROM cars');
    const columnNames = columns.map(c => c.Field);
    
    if (!columnNames.includes('price_24h')) {
      await pool.query('ALTER TABLE cars ADD COLUMN price_24h DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne price_24h');
    }
    if (!columnNames.includes('price_48h')) {
      await pool.query('ALTER TABLE cars ADD COLUMN price_48h DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne price_48h');
    }
    if (!columnNames.includes('price_48h_wk')) {
      await pool.query('ALTER TABLE cars ADD COLUMN price_48h_wk DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne price_48h_wk');
    }
    if (!columnNames.includes('price_72h_wk')) {
      await pool.query('ALTER TABLE cars ADD COLUMN price_72h_wk DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne price_72h_wk');
    }
    if (!columnNames.includes('price_mon_fri')) {
      await pool.query('ALTER TABLE cars ADD COLUMN price_mon_fri DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne price_mon_fri');
    }
    if (!columnNames.includes('weekend_price')) {
      await pool.query('ALTER TABLE cars ADD COLUMN weekend_price DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne weekend_price');
    }
    if (!columnNames.includes('weekly_price')) {
      await pool.query('ALTER TABLE cars ADD COLUMN weekly_price DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne weekly_price');
    }
    if (!columnNames.includes('monthly_price')) {
      await pool.query('ALTER TABLE cars ADD COLUMN monthly_price DECIMAL(10, 2)');
      console.log('✅ Migration: Ajout colonne monthly_price');
    }
    if (!columnNames.includes('caution_amount')) {
      await pool.query('ALTER TABLE cars ADD COLUMN caution_amount INT DEFAULT NULL');
      console.log('✅ Migration: Ajout colonne caution_amount');
    }
    if (!columnNames.includes('min_license_years')) {
      await pool.query('ALTER TABLE cars ADD COLUMN min_license_years INT DEFAULT NULL');
      console.log('✅ Migration: Ajout colonne min_license_years');
    }
    if (!columnNames.includes('has_promo')) {
      await pool.query('ALTER TABLE cars ADD COLUMN has_promo BOOLEAN DEFAULT FALSE');
      console.log('✅ Migration: Ajout colonne has_promo');
    }
    if (!columnNames.includes('promo_type')) {
      await pool.query("ALTER TABLE cars ADD COLUMN promo_type VARCHAR(20) DEFAULT 'percentage'");
      console.log('✅ Migration: Ajout colonne promo_type');
    }
    if (!columnNames.includes('promo_value')) {
      await pool.query('ALTER TABLE cars ADD COLUMN promo_value DECIMAL(10, 2) DEFAULT 0');
      console.log('✅ Migration: Ajout colonne promo_value');
    }

    // Migration image_url: VARCHAR -> LONGTEXT pour supporter les images base64
    const imageUrlCol = columns.find(c => c.Field === 'image_url');
    if (imageUrlCol && imageUrlCol.Type.toLowerCase() !== 'longtext') {
      await pool.query('ALTER TABLE cars MODIFY COLUMN image_url LONGTEXT');
      console.log('✅ Migration: image_url converti en LONGTEXT (support base64)');
    }

    const [userColumns] = await pool.query('SHOW COLUMNS FROM users');
    const userColNames = userColumns.map(c => c.Field);
    if (!userColNames.includes('is_verified')) {
      await pool.query('ALTER TABLE users ADD COLUMN is_verified BOOLEAN DEFAULT FALSE');
      console.log('✅ Migration: Ajout colonne is_verified sur users');
    }

    // Mise à jour de l''enum pour les documents
    try {
      await pool.query("ALTER TABLE user_documents MODIFY COLUMN document_type ENUM('id_card_front', 'id_card_back', 'license_front', 'license_back', 'proof_of_address', 'other') NOT NULL");
      console.log('✅ Migration: Mise à jour enum document_type');
    } catch (e) {
      console.warn('⚠️ Note Migration Enum:', e.message);
    }

    // Ajout colonne rejection_reason
    try {
      const [docColumns] = await pool.query('SHOW COLUMNS FROM user_documents');
      const docColNames = docColumns.map(c => c.Field);
      if (!docColNames.includes('rejection_reason')) {
        await pool.query('ALTER TABLE user_documents ADD COLUMN rejection_reason TEXT');
        console.log('✅ Migration: Ajout colonne rejection_reason sur user_documents');
      }
    } catch (e) {
      console.warn('⚠️ Note Migration rejection_reason:', e.message);
    }

    // Table des abonnements Web Push (notifications admin)
    try {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS push_subscriptions (
          id INT AUTO_INCREMENT PRIMARY KEY,
          user_id INT NOT NULL,
          endpoint TEXT NOT NULL,
          endpoint_hash VARCHAR(64) NOT NULL,
          p256dh VARCHAR(255) NOT NULL,
          auth VARCHAR(255) NOT NULL,
          user_agent VARCHAR(255),
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
          UNIQUE KEY unique_endpoint_hash (endpoint_hash),
          INDEX idx_push_user_id (user_id),
          FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
        )
      `);
      console.log('✅ Migration: Table push_subscriptions prête');
    } catch (e) {
      console.warn('⚠️ Note Migration push_subscriptions:', e.message);
    }
  } catch (error) {
    console.warn('⚠️ Note Migration:', error.message);
  }
}
runMigrations();

// Middleware
app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ limit: '50mb', extended: true }));

// Routes API
const apiRouter = express.Router();
apiRouter.use('/users', require('./routes/users'));
apiRouter.use('/bookings', require('./routes/bookings'));
apiRouter.use('/documents', require('./routes/documents'));
apiRouter.use('/cars', require('./routes/cars'));
apiRouter.use('/contact', require('./routes/contact'));
apiRouter.use('/settings', require('./routes/settings'));
apiRouter.use('/push', require('./routes/push'));

// Définir les routes de santé et racine sur le router API aussi
apiRouter.get('/health', (req, res) => res.json({ status: 'ok', message: 'API healthy' }));

// Monter le router API
app.use('/api', apiRouter);
// Fallback pour la racine du serveur
app.get('/', (req, res) => res.json({ status: 'ok', message: 'API ChopTaLoc Root' }));

// Route de santé
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', message: 'API ChopTaLoc fonctionne' });
});

// Route racine
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'API ChopTaLoc' });
});

// Gestion des erreurs
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(500).json({ error: 'Erreur serveur interne' });
});

// Démarrage du serveur
app.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Serveur API ChopTaLoc démarré sur le port ${PORT}`);
  console.log(`🔌 API disponible sur /api/*`);
});
