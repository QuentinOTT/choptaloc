const express = require('express');
const router = express.Router();
const pool = require('../config/database');
const { quoteBooking, promoDiscount } = require('../lib/promotions');
const { money } = require('../lib/pricing');
const fs = require('fs');
const path = require('path');
const { notifyAdminsNewBooking } = require('../services/pushService');

// Configuration Mailjet
const Mailjet = require('node-mailjet');
const mailjet = new Mailjet({
  apiKey: process.env.MJ_APIKEY_PUBLIC,
  apiSecret: process.env.MJ_APIKEY_PRIVATE,
});

const DEFAULT_OWNER_NAME = 'Clarence Ntone';
const DEFAULT_OWNER_EMAIL = 'choptalocservice@gmail.com';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatBookingDate(dateStr) {
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return String(dateStr || 'Non renseignée');
  return d.toLocaleDateString('fr-FR', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' });
}

function getBookingDuration(startDate, endDate) {
  const start = new Date(startDate);
  const end = new Date(endDate);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return 1;
  return Math.max(1, Math.ceil(Math.abs(end - start) / (1000 * 60 * 60 * 24)));
}

async function getSettingValue(key) {
  if (!pool || typeof pool.query !== 'function') return null;
  try {
    const [rows] = await pool.query('SELECT value FROM settings WHERE key_name = ? LIMIT 1', [key]);
    if (Array.isArray(rows) && rows.length > 0 && rows[0]?.value !== undefined && rows[0]?.value !== null) {
      return String(rows[0].value);
    }
  } catch (err) {
    console.warn(`⚠️ Impossible de lire le réglage ${key}:`, err.message || err);
  }
  return null;
}

function buildOwnerNotificationHtml(vars) {
  const v = Object.fromEntries(Object.entries(vars).map(([k, val]) => [k, escapeHtml(val)]));
  return `<!DOCTYPE html>
<html lang="fr">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Nouvelle demande de réservation - ChopTaLoc</title>
</head>
<body style="margin:0; padding:0; background-color:#0c0e12; font-family:'Montserrat',Arial,Helvetica,sans-serif;">
<div style="display:none; max-height:0; overflow:hidden; mso-hide:all;">
  Nouvelle demande de réservation #${v.booking_id} pour ${v.vehicle_name} (${v.total_price}€) par ${v.client_name}.
</div>
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#0c0e12;">
<tr><td align="center" style="padding:24px 16px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="600" style="max-width:600px; width:100%;">
  <tr><td style="padding:32px 0 24px; text-align:center;">
    <table role="presentation" cellpadding="0" cellspacing="0" align="center">
    <tr>
      <td style="padding-right:10px; vertical-align:middle;">
        <img src="https://choptaloc.fr/favicon.ico" alt="ChopTaLoc" width="44" height="44" style="border-radius:10px; display:block;" />
      </td>
      <td style="vertical-align:middle;">
        <span style="font-family:'Montserrat',Arial,sans-serif; font-weight:900; font-size:22px; color:#ffffff; letter-spacing:-0.5px; font-style:italic;">CHOPTALOC</span>
      </td>
    </tr>
    </table>
  </td></tr>

  <tr><td>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#171b22; border-radius:16px; border:1px solid rgba(255,255,255,0.08); overflow:hidden;">
      <tr><td style="height:4px; background:linear-gradient(90deg,#F97316,#FBBF24);font-size:0;line-height:0;">&nbsp;</td></tr>
      <tr><td style="padding:40px 36px 32px; text-align:center;">
        <table role="presentation" cellpadding="0" cellspacing="0" align="center">
        <tr><td style="width:64px; height:64px; background-color:rgba(249,115,22,0.14); border-radius:50%; text-align:center; vertical-align:middle; font-size:28px;">
          🔔
        </td></tr>
        </table>
        <h1 style="font-family:'Montserrat',Arial,sans-serif; font-size:24px; font-weight:800; color:#ffffff; margin:20px 0 8px;">
          Nouvelle demande de réservation
        </h1>
        <p style="font-family:'Montserrat',Arial,sans-serif; font-size:14px; color:#8b8fa3; margin:0 0 8px; line-height:1.6;">
          Bonjour <strong style="color:#ffffff;">${v.owner_name}</strong>, une nouvelle demande de réservation a été émise sur le site et attend votre validation.
        </p>
        <p style="font-family:'Montserrat',Arial,sans-serif; font-size:12px; color:#6b6f82; margin:0;">
          Demande n° <strong style="color:#F97316;">#${v.booking_id}</strong>
        </p>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="height:16px; font-size:0; line-height:0;">&nbsp;</td></tr>

  <tr><td>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#171b22; border-radius:16px; border:1px solid rgba(255,255,255,0.08);">
      <tr><td style="padding:28px 36px;">
        <p style="font-family:'Montserrat',Arial,sans-serif; font-size:11px; font-weight:700; color:#F97316; text-transform:uppercase; letter-spacing:2px; margin:0 0 16px;">
          👤&nbsp; Informations client
        </p>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0; width:45%;">Nom du client</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.client_name}</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">Email</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.client_email}</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">Téléphone</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.client_phone}</td>
          </tr>
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="height:16px; font-size:0; line-height:0;">&nbsp;</td></tr>

  <tr><td>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#171b22; border-radius:16px; border:1px solid rgba(255,255,255,0.08);">
      <tr><td style="padding:28px 36px;">
        <p style="font-family:'Montserrat',Arial,sans-serif; font-size:11px; font-weight:700; color:#F97316; text-transform:uppercase; letter-spacing:2px; margin:0 0 16px;">
          🚗&nbsp; Détails de la demande
        </p>
        <p style="font-size:20px; font-weight:800; color:#ffffff; margin:0 0 4px;">${v.vehicle_name}</p>
        <p style="font-size:13px; color:#F97316; font-weight:600; margin:0 0 20px;">${v.vehicle_tag}</p>
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-top:1px solid rgba(255,255,255,0.06); padding-top:12px;">
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0; width:45%;">📅 Début</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.start_date} (${v.pickup_time})</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">📅 Fin</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.end_date} (${v.dropoff_time})</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">⏱ Durée</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.duration} jour(s)</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">📍 Lieu de départ</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.pickup_location}</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">📍 Lieu de retour</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.return_location}</td>
          </tr>
          <tr><td colspan="2" style="border-bottom:1px solid rgba(255,255,255,0.06);"></td></tr>
          <tr>
            <td style="font-size:13px; color:#8b8fa3; padding:8px 0;">📝 Notes</td>
            <td style="font-size:13px; color:#ffffff; font-weight:600; padding:8px 0; text-align:right;">${v.notes}</td>
          </tr>
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="height:16px; font-size:0; line-height:0;">&nbsp;</td></tr>

  <tr><td>
    <table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="background-color:#171b22; border-radius:16px; border:1px solid rgba(249,115,22,0.25);">
      <tr><td style="padding:28px 36px;">
        <table role="presentation" cellpadding="0" cellspacing="0" width="100%">
        <tr>
          <td style="font-size:16px; color:#8b8fa3;">Montant estimé</td>
          <td align="right" style="font-size:28px; font-weight:900; color:#F97316;">${v.total_price}€</td>
        </tr>
        </table>
      </td></tr>
    </table>
  </td></tr>

  <tr><td style="padding:32px 24px; text-align:center;">
    <a href="https://choptaloc.fr/admin" target="_blank" style="display:inline-block; background:linear-gradient(90deg,#F97316,#FBBF24); color:#ffffff; font-size:14px; font-weight:800; text-decoration:none; padding:16px 32px; border-radius:12px; text-transform:uppercase; letter-spacing:1px;">
      Gérer dans la console admin →
    </a>
  </td></tr>

  <tr><td style="padding:24px 24px 40px; text-align:center; border-top:1px solid rgba(255,255,255,0.05);">
    <p style="font-size:12px; color:#4b4f63; margin:0;">
      Notification automatique ChopTaLoc · Console Propriétaire
    </p>
  </td></tr>
</table>
</td></tr>
</table>
</body>
</html>`;
}

// Fonction d'envoi de l'email de confirmation
async function sendBookingConfirmationEmail(bookingId, bookingData, carData, userData, type = 'pending') {
  try {
    if (!process.env.MJ_APIKEY_PUBLIC || !process.env.MJ_APIKEY_PRIVATE) {
      console.warn('⚠️ Mailjet non configuré, email de confirmation non envoyé');
      return;
    }

    const duration = getBookingDuration(bookingData.startDate, bookingData.endDate);
    const firstName = userData.first_name || userData.firstName || 'Client';
    const lastName = userData.last_name || userData.lastName || '';
    const fullName = [firstName, lastName].filter(Boolean).join(' ') || 'Client';

    // Sélection du template ID
    const templateId = type === 'confirmed' ? 7976290 : 7976373;
    const subject = type === 'confirmed' 
      ? `✅ Réservation Confirmée #${bookingId} - ${carData.brand} ${carData.model}`
      : `⏳ Demande de réservation #${bookingId} - En attente`;

    await mailjet
      .post('send', { version: 'v3.1' })
      .request({
        Messages: [
          {
            From: {
              Email: 'quentix05@gmail.com',
              Name: 'Choptaloc Service',
            },
            To: [
              {
                Email: userData.email,
                Name: fullName,
              },
            ],
            TemplateID: templateId,
            TemplateLanguage: true,
            Subject: subject,
            Variables: {
              first_name: firstName,
              booking_id: String(bookingId),
              vehicle_name: `${carData.brand} ${carData.model}`,
              vehicle_tag: carData.tag || 'Premium',
              start_date: formatBookingDate(bookingData.startDate),
              end_date: formatBookingDate(bookingData.endDate),
              duration: String(duration),
              pickup_time: bookingData.pickupTime || 'À convenir',
              dropoff_time: bookingData.dropoffTime || 'À convenir',
              pickup_location: bookingData.pickupLocation || 'Sur place',
              return_location: bookingData.returnLocation || 'Sur place',
              total_price: String(bookingData.totalPrice),
              caution_amount: carData.caution_amount ? String(carData.caution_amount) : '1000',
              company_phone: '07 68 00 13 47',
            },
          },
        ],
      });

    console.log(`✅ Email ${type} envoyé pour la réservation #${bookingId} à ${userData.email}`);
  } catch (err) {
    console.error(`❌ Erreur envoi email ${type} #${bookingId}:`, err.message || err);
  }
}

// Fonction d'envoi de l'email de notification au propriétaire pour une nouvelle demande
async function sendOwnerNewBookingNotificationEmail(bookingId, bookingData, carData, userData = {}) {
  try {
    if (!process.env.MJ_APIKEY_PUBLIC || !process.env.MJ_APIKEY_PRIVATE) {
      console.warn('⚠️ Mailjet non configuré, email de notification propriétaire non envoyé');
      return;
    }

    const configuredOwnerEmail = await getSettingValue('owner_notification_email');
    const ownerEmail = (
      process.env.OWNER_NOTIFICATION_EMAIL ||
      (configuredOwnerEmail && configuredOwnerEmail.trim()) ||
      DEFAULT_OWNER_EMAIL
    ).trim();

    if (!ownerEmail) {
      console.warn('⚠️ Email propriétaire non configuré, notification non envoyée');
      return;
    }

    const duration = getBookingDuration(bookingData.startDate, bookingData.endDate);
    const clientFirst = userData?.first_name || userData?.firstName || bookingData?.firstName || bookingData?.first_name || '';
    const clientLast = userData?.last_name || userData?.lastName || bookingData?.lastName || bookingData?.last_name || '';
    const clientName = [clientFirst, clientLast].filter(Boolean).join(' ') || 'Client';
    const clientEmail = userData?.email || bookingData?.email || 'Non renseigné';
    const clientPhone = userData?.phone || bookingData?.phone || 'Non renseigné';
    const vehicleName = `${carData.brand} ${carData.model}`;
    const startDateFormatted = formatBookingDate(bookingData.startDate);
    const endDateFormatted = formatBookingDate(bookingData.endDate);
    const notesText = bookingData.notes && String(bookingData.notes).trim()
      ? String(bookingData.notes).trim()
      : 'Aucune note';

    const variables = {
      owner_name: DEFAULT_OWNER_NAME,
      booking_id: String(bookingId),
      client_name: clientName,
      client_email: clientEmail,
      client_phone: clientPhone,
      vehicle_name: vehicleName,
      vehicle_tag: carData.tag || 'Premium',
      start_date: startDateFormatted,
      end_date: endDateFormatted,
      duration: String(duration),
      pickup_time: bookingData.pickupTime || 'À convenir',
      dropoff_time: bookingData.dropoffTime || 'À convenir',
      pickup_location: bookingData.pickupLocation || 'Sur place',
      return_location: bookingData.returnLocation || 'Sur place',
      total_price: String(bookingData.totalPrice),
      notes: notesText,
    };

    const subject = `🔔 Nouvelle demande de réservation #${bookingId} - ${vehicleName}`;
    const ownerTemplateId = Number(process.env.MJ_OWNER_TEMPLATE_ID);

    const message = {
      From: {
        Email: 'quentix05@gmail.com',
        Name: 'Choptaloc Service',
      },
      To: [
        {
          Email: ownerEmail,
          Name: DEFAULT_OWNER_NAME,
        },
      ],
      Subject: subject,
    };

    if (Number.isInteger(ownerTemplateId) && ownerTemplateId > 0) {
      message.TemplateID = ownerTemplateId;
      message.TemplateLanguage = true;
      message.Variables = variables;
    } else {
      message.TextPart = [
        `Bonjour ${DEFAULT_OWNER_NAME},`,
        '',
        `Une nouvelle demande de réservation (#${bookingId}) a été émise sur le site ChopTaLoc.`,
        '',
        `Client : ${clientName} (${clientEmail} / ${clientPhone})`,
        `Véhicule : ${vehicleName}`,
        `Dates : du ${startDateFormatted} (${variables.pickup_time}) au ${endDateFormatted} (${variables.dropoff_time}) - ${duration} jour(s)`,
        `Lieu départ : ${variables.pickup_location}`,
        `Lieu retour : ${variables.return_location}`,
        `Montant estimé : ${variables.total_price}€`,
        `Notes : ${notesText}`,
        '',
        'Consultez la console admin pour valider ou refuser cette demande : https://choptaloc.fr/admin',
      ].join('\n');
      message.HTMLPart = buildOwnerNotificationHtml(variables);
    }

    await mailjet
      .post('send', { version: 'v3.1' })
      .request({ Messages: [message] });

    console.log(`✅ Email de notification propriétaire envoyé pour la réservation #${bookingId} à ${ownerEmail}`);
  } catch (err) {
    console.error(`❌ Erreur envoi email notification propriétaire #${bookingId}:`, err.message || err);
  }
}

// Route d'urgence pour corriger le schéma de base de données en production
router.get('/fix-schema', async (req, res) => {
  try {
    const results = [];
    
    // 1. user_id optionnel
    try {
      await pool.query('ALTER TABLE bookings MODIFY COLUMN user_id INT NULL');
      results.push('user_id rendu optionnel');
    } catch (e) { results.push('Erreur user_id: ' + e.message); }

    // 2. champs optionnels bookings
    try {
      await pool.query('ALTER TABLE bookings MODIFY COLUMN driver_license_date DATE NULL');
      results.push('driver_license_date rendu optionnel');
    } catch (e) { results.push('Erreur date permis: ' + e.message); }

    try {
      await pool.query('ALTER TABLE bookings MODIFY COLUMN driver_license_number VARCHAR(255) NULL');
      results.push('driver_license_number rendu optionnel');
    } catch (e) { results.push('Erreur numéro permis: ' + e.message); }

    // 3. ajout colonnes cars
    try {
      await pool.query('ALTER TABLE cars ADD COLUMN caution_amount DECIMAL(10, 2) DEFAULT 1000');
      results.push('caution_amount ajoutée');
    } catch (e) { results.push('Erreur caution: ' + e.message); }

    try {
      await pool.query('ALTER TABLE cars ADD COLUMN min_license_years INT DEFAULT 2');
      results.push('min_license_years ajoutée');
    } catch (e) { results.push('Erreur min years: ' + e.message); }

    // 4. Clio V
    try {
      const clioSpecs = JSON.stringify(["145 cv", "Automatique", "5 places", "Hybride"]);
      await pool.query(
        'UPDATE cars SET specs = ?, model = "Clio V Esprit Alpine", tag = "145 CV - Hybride - 2023" WHERE id = 4 OR (brand = "Renault" AND model LIKE "Clio%")',
        [clioSpecs]
      );
      results.push('Clio V mise à jour');
    } catch (e) { results.push('Erreur clio: ' + e.message); }

    // 5. ajout is_admin_proposal
    try {
      await pool.query('ALTER TABLE modification_requests ADD COLUMN is_admin_proposal TINYINT(1) DEFAULT 0');
      results.push('is_admin_proposal ajoutée');
    } catch (e) { results.push('Erreur is_admin_proposal: ' + e.message); }

    res.json({ success: true, log: results });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Créer une réservation
router.post('/', async (req, res) => {
  let connection;
  try {
    connection = await pool.getConnection();
    await connection.beginTransaction();
    const { carId, userId, startDate, endDate, pickupLocation, returnLocation, notes, driverLicenseNumber, driverLicenseDate } = req.body;

    const quote = await quoteBooking(connection, carId, startDate, endDate);
    let totalPrice = quote.total;
    const code = String(req.body.promoCode || '').trim().toUpperCase();
    if (code) {
      const [[promo]] = await connection.query('SELECT * FROM promo_codes WHERE code = ? FOR UPDATE', [code]);
      if (promo?.car_id !== null && promo?.car_id !== undefined && Number(promo.car_id) !== Number(carId)) {
        throw new Error('Ce code promo ne s’applique pas à ce véhicule');
      }
      totalPrice = money(totalPrice - promoDiscount(promo, totalPrice));
      await connection.query('UPDATE promo_codes SET current_uses = current_uses + 1 WHERE id = ?', [promo.id]);
    }
    if (!Number.isFinite(Number(req.body.totalPrice)) || Math.abs(Number(req.body.totalPrice) - totalPrice) > 0.01) {
      await connection.rollback();
      return res.status(409).json({ error: 'Le tarif a changé. Rechargez le véhicule et vérifiez le nouveau prix avant de réserver.', totalPrice });
    }
    req.body.totalPrice = totalPrice;

    const [result] = await connection.query(
      'INSERT INTO bookings (car_id, user_id, start_date, end_date, pickup_location, dropoff_location, total_price, notes, status, driver_license_number, driver_license_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, "pending", ?, ?)',
      [
        carId, 
        userId, 
        startDate, 
        endDate, 
        pickupLocation, 
        returnLocation, 
        totalPrice, 
        notes, 
        driverLicenseNumber && driverLicenseNumber.trim() !== "" ? driverLicenseNumber : null, 
        driverLicenseDate && driverLicenseDate.trim() !== "" ? driverLicenseDate : null
      ]
    );

    await connection.commit();
    const bookingId = result.insertId;

    // Envoi des emails de notification + notification push aux admins (async, non-bloquant)
    if (pool && typeof pool.query === 'function') {
      (async () => {
        try {
          const [[car]] = await pool.query('SELECT brand, model, tag, caution_amount FROM cars WHERE id = ?', [carId]);
          let user = null;

          if (userId) {
            const [[foundUser]] = await pool.query('SELECT first_name, last_name, email, phone FROM users WHERE id = ?', [userId]);
            user = foundUser || null;
          }

          if (user && user.email && car) {
            sendBookingConfirmationEmail(bookingId, req.body, car, user);
          }

          if (car) {
            sendOwnerNewBookingNotificationEmail(bookingId, req.body, car, user || {});
          }

          const carName = car ? `${car.brand} ${car.model}` : 'Véhicule';
          const clientName = user
            ? `${user.first_name || ''} ${user.last_name || ''}`.trim() || user.email
            : 'Un client';

          await notifyAdminsNewBooking({
            bookingId,
            carName,
            clientName,
            startDate,
            endDate,
            totalPrice,
          });
        } catch (notifyErr) {
          console.error('⚠️ Erreur notifications post-réservation:', notifyErr.message);
        }
      })();
    }

    res.status(201).json({ success: true, bookingId });
  } catch (error) {
    if (connection) await connection.rollback();
    console.error('Erreur création réservation:', error);
    if (/code promo|montant minimum|dates de réservation|véhicule non trouvé/i.test(error.message)) return res.status(400).json({ error: error.message });
    res.status(500).json({ error: 'Erreur lors de la création de la réservation' });
  } finally {
    if (connection) connection.release();
  }
});

// Récupérer toutes les réservations (avec pagination)
router.get('/', async (req, res) => {
  try {
    const page  = Math.max(1, parseInt(req.query.page)  || 1);
    const limit = Math.min(100, parseInt(req.query.limit) || 50);
    const offset = (page - 1) * limit;

    const [[{ total }]] = await pool.query('SELECT COUNT(*) as total FROM bookings');

    const [bookings] = await pool.query(`
      SELECT b.*, u.first_name, u.last_name, u.email, c.brand, c.model 
      FROM bookings b 
      LEFT JOIN users u ON b.user_id = u.id 
      LEFT JOIN cars c ON b.car_id = c.id 
      ORDER BY b.created_at DESC
      LIMIT ? OFFSET ?
    `, [limit, offset]);

    res.json({
      data: bookings,
      pagination: {
        page,
        limit,
        total,
        pages: Math.ceil(total / limit),
      }
    });
  } catch (error) {
    console.error('Erreur récupération réservations:', error);
    res.status(500).json({ error: 'Erreur lors de la récupération des réservations' });
  }
});

// Récupérer les statistiques mensuelles du chiffre d'affaires
router.get('/stats/monthly', async (req, res) => {
  try {
    const ownerEmail = DEFAULT_OWNER_EMAIL;
    const rawExcludeOwner = req.query?.excludeOwner;
    let excludeOwner = false;

    if (rawExcludeOwner === 'true' || rawExcludeOwner === '1') {
      excludeOwner = true;
    } else if (rawExcludeOwner === 'false' || rawExcludeOwner === '0') {
      excludeOwner = false;
    } else {
      excludeOwner = (await getSettingValue('exclude_owner_from_stats')) === 'true';
    }

    const ownerFilterClause = excludeOwner
      ? ' AND (u.email IS NULL OR LOWER(TRIM(u.email)) != LOWER(TRIM(?)))'
      : '';
    const ownerFilterParams = excludeOwner ? [ownerEmail] : [];

    const [rows] = await pool.query(`
      SELECT 
        DATE_FORMAT(b.start_date, '%Y-%m') as month_key,
        YEAR(b.start_date) as year,
        MONTH(b.start_date) as month_num,
        COUNT(*) as total_bookings,
        SUM(CASE WHEN b.status IN ('confirmed', 'completed') THEN 1 ELSE 0 END) as confirmed_count,
        SUM(CASE WHEN b.status = 'pending' THEN 1 ELSE 0 END) as pending_count,
        SUM(CASE WHEN b.status = 'cancelled' THEN 1 ELSE 0 END) as cancelled_count,
        COALESCE(SUM(CASE WHEN b.status IN ('confirmed', 'completed') THEN b.total_price ELSE 0 END), 0) as revenue
      FROM bookings b
      LEFT JOIN users u ON b.user_id = u.id
      WHERE b.start_date IS NOT NULL${ownerFilterClause}
      GROUP BY DATE_FORMAT(b.start_date, '%Y-%m'), YEAR(b.start_date), MONTH(b.start_date)
      ORDER BY month_key DESC
    `, ownerFilterParams);

    const [statusRows] = await pool.query(`
      SELECT
        b.status,
        COUNT(*) as count
      FROM bookings b
      LEFT JOIN users u ON b.user_id = u.id
      WHERE 1=1${ownerFilterClause}
      GROUP BY b.status
    `, ownerFilterParams);

    const statusCounts = {
      pending: 0,
      confirmed: 0,
      cancelled: 0,
      completed: 0,
    };
    for (const row of statusRows) {
      if (row.status && Object.prototype.hasOwnProperty.call(statusCounts, row.status)) {
        statusCounts[row.status] = Number(row.count) || 0;
      }
    }

    const [vehicleBookingRows] = await pool.query(`
      SELECT
        b.car_id,
        b.start_date,
        b.end_date,
        b.total_price
      FROM bookings b
      LEFT JOIN users u ON b.user_id = u.id
      WHERE b.status IN ('confirmed', 'completed')${ownerFilterClause}
    `, ownerFilterParams);

    const now = new Date();
    const past30Start = new Date(now);
    past30Start.setDate(past30Start.getDate() - 30);

    const vehicleMap = {};
    for (const row of vehicleBookingRows) {
      const carKey = String(row.car_id);
      if (!vehicleMap[carKey]) {
        vehicleMap[carKey] = { revenue: 0, bookedDaysSet: new Set() };
      }
      vehicleMap[carKey].revenue += parseFloat(row.total_price) || 0;

      if (row.start_date && row.end_date) {
        const s = new Date(row.start_date);
        const e = new Date(row.end_date);
        if (!Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime())) {
          const cur = new Date(Math.max(s.getTime(), past30Start.getTime()));
          const end = new Date(Math.min(e.getTime(), now.getTime()));
          while (cur <= end) {
            vehicleMap[carKey].bookedDaysSet.add(cur.toISOString().slice(0, 10));
            cur.setDate(cur.getDate() + 1);
          }
        }
      }
    }

    const vehicleStats = {};
    for (const [carKey, info] of Object.entries(vehicleMap)) {
      const bookedDays = info.bookedDaysSet.size;
      vehicleStats[carKey] = {
        revenue: Math.round(info.revenue * 100) / 100,
        bookedDays,
        occupancyRate: Math.min(100, Math.round((bookedDays / 30) * 100)),
      };
    }

    const [ownerRows] = await pool.query(`
      SELECT
        COUNT(*) as total_bookings,
        SUM(CASE WHEN b.status IN ('confirmed', 'completed') THEN 1 ELSE 0 END) as confirmed_count,
        COALESCE(SUM(CASE WHEN b.status IN ('confirmed', 'completed') THEN b.total_price ELSE 0 END), 0) as revenue
      FROM bookings b
      INNER JOIN users u ON b.user_id = u.id
      WHERE LOWER(TRIM(u.email)) = LOWER(TRIM(?))
    `, [ownerEmail]);

    const ownerSummaryRow = ownerRows?.[0] || {};
    const ownerSummary = {
      totalBookings: Number(ownerSummaryRow.total_bookings) || 0,
      confirmedCount: Number(ownerSummaryRow.confirmed_count) || 0,
      revenue: parseFloat(ownerSummaryRow.revenue) || 0,
    };

    const monthsNames = [
      'Janvier', 'Février', 'Mars', 'Avril', 'Mai', 'Juin',
      'Juillet', 'Août', 'Septembre', 'Octobre', 'Novembre', 'Décembre'
    ];

    const monthlyStats = rows.map((r) => {
      const year = Number(r.year);
      const monthNum = Number(r.month_num);
      const revenue = parseFloat(r.revenue) || 0;
      const confirmedCount = Number(r.confirmed_count) || 0;
      const totalBookings = Number(r.total_bookings) || 0;
      const averageBasket = confirmedCount > 0 ? Math.round(revenue / confirmedCount) : 0;
      const label = `${monthsNames[monthNum - 1] || monthNum} ${year}`;

      return {
        monthKey: r.month_key,
        label,
        year,
        monthNum,
        revenue,
        confirmedCount,
        pendingCount: Number(r.pending_count) || 0,
        cancelledCount: Number(r.cancelled_count) || 0,
        totalBookings,
        averageBasket,
      };
    });

    // Ajouter le taux de croissance vs le mois précédent
    for (let i = 0; i < monthlyStats.length; i++) {
      const current = monthlyStats[i];
      const previous = monthlyStats[i + 1];
      if (previous && previous.revenue > 0) {
        const growth = ((current.revenue - previous.revenue) / previous.revenue) * 100;
        current.growth = Math.round(growth * 10) / 10;
      } else if (previous && previous.revenue === 0 && current.revenue > 0) {
        current.growth = 100;
      } else {
        current.growth = null;
      }
    }

    const confirmedCount = monthlyStats.reduce((s, m) => s + m.confirmedCount, 0);
    const revenue = monthlyStats.reduce((s, m) => s + m.revenue, 0);
    const totalBookings = monthlyStats.reduce((s, m) => s + m.totalBookings, 0);

    res.json({
      success: true,
      data: monthlyStats,
      totals: {
        revenue,
        confirmedCount,
        totalBookings,
        averageBasket: confirmedCount > 0 ? Math.round(revenue / confirmedCount) : 0,
      },
      excludeOwner,
      ownerEmail,
      ownerName: DEFAULT_OWNER_NAME,
      ownerSummary,
      statusCounts,
      vehicleStats,
    });
  } catch (error) {
    console.error('Erreur récupération statistiques mensuelles:', error);
    res.status(500).json({ error: 'Erreur lors de la récupération des statistiques mensuelles' });
  }
});

// Récupérer les réservations d'un utilisateur
router.get('/user/:userId', async (req, res) => {
  try {
    const [bookings] = await pool.query(`
      SELECT b.*, c.brand, c.model 
      FROM bookings b 
      LEFT JOIN cars c ON b.car_id = c.id 
      WHERE b.user_id = ? 
      ORDER BY b.created_at DESC
    `, [req.params.userId]);
    res.json(bookings);
  } catch (error) {
    console.error('Erreur récupération réservations utilisateur:', error);
    res.status(500).json({ error: 'Erreur lors de la récupération des réservations' });
  }
});

// Mettre à jour le statut d'une réservation
router.put('/:id/status', async (req, res) => {
  try {
    const { status } = req.body;
    const bookingId = req.params.id;

    await pool.query(
      'UPDATE bookings SET status = ? WHERE id = ?',
      [status, bookingId]
    );

    // Si confirmé, envoyer l'email de validation
    if (status === 'confirmed') {
      try {
        // Récupérer toutes les infos nécessaires
        const [rows] = await pool.query(`
          SELECT b.*, u.first_name, u.last_name, u.email, c.brand, c.model, c.tag, c.caution_amount 
          FROM bookings b
          JOIN users u ON b.user_id = u.id
          JOIN cars c ON b.car_id = c.id
          WHERE b.id = ?
        `, [bookingId]);
        
        if (rows.length > 0) {
          const data = rows[0];
          // Adapter format pour sendBookingConfirmationEmail
          const bookingData = {
            startDate: data.start_date,
            endDate: data.end_date,
            pickupTime: data.pickup_time,
            dropoffTime: data.dropoff_time,
            pickupLocation: data.pickup_location,
            returnLocation: data.dropoff_location,
            totalPrice: data.total_price
          };
          const carData = { brand: data.brand, model: data.model, tag: data.tag, caution_amount: data.caution_amount };
          const userData = { firstName: data.first_name, lastName: data.last_name, email: data.email };
          
          sendBookingConfirmationEmail(bookingId, bookingData, carData, userData, 'confirmed');
        }
      } catch (emailErr) {
        console.error('⚠️ Erreur lors de l\'envoi de l\'email de confirmation admin:', emailErr.message);
      }
    }

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur mise à jour statut réservation:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du statut' });
  }
});

// Mettre à jour une réservation (champs variés)
router.put('/:id', async (req, res) => {
  try {
    const fields = req.body;
    const allowedFields = ['start_date', 'end_date', 'pickup_location', 'dropoff_location', 'total_price', 'status', 'notes', 'driver_license_number', 'driver_license_date', 'pickup_time', 'dropoff_time'];
    
    // Mapper les noms camelCase du frontend vers snake_case de la DB si nécessaire
    const mappedFields = {};
    Object.keys(fields).forEach(key => {
      const dbKey = key.replace(/[A-Z]/g, letter => `_${letter.toLowerCase()}`);
      if (allowedFields.includes(dbKey)) {
        mappedFields[dbKey] = fields[key];
      } else if (allowedFields.includes(key)) {
        mappedFields[key] = fields[key];
      }
    });

    if (Object.keys(mappedFields).length === 0) {
      return res.status(400).json({ error: 'Aucun champ valide à mettre à jour' });
    }

    const setClause = Object.keys(mappedFields).map(key => `${key} = ?`).join(', ');
    const values = Object.values(mappedFields);
    values.push(req.params.id);

    await pool.query(
      `UPDATE bookings SET ${setClause} WHERE id = ?`,
      values
    );

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur mise à jour réservation:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour de la réservation' });
  }
});

// Créer une demande de modification
router.post('/:id/modifications', async (req, res) => {
  try {
    const { changes, requestedBy, isAdminProposal } = req.body;
    console.log('Demande de modification reçue:', { bookingId: req.params.id, requestedBy, isAdminProposal });

    // S'assurer que requestedBy est un nombre ou null
    const proposerId = requestedBy && !isNaN(requestedBy) ? parseInt(requestedBy) : null;

    const [result] = await pool.query(
      'INSERT INTO modification_requests (booking_id, requested_by, changes, status, is_admin_proposal) VALUES (?, ?, ?, "pending", ?)',
      [
        req.params.id, 
        proposerId, 
        JSON.stringify(changes), 
        isAdminProposal ? 1 : 0
      ]
    );

    res.status(201).json({ success: true, modificationId: result.insertId });
  } catch (error) {
    console.error('Erreur création demande modification:', error);
    res.status(500).json({ 
      error: 'Erreur lors de la création de la demande de modification',
      details: error.message 
    });
  }
});

// Récupérer toutes les demandes de modification
router.get('/modifications/all', async (req, res) => {
  try {
    const [modifications] = await pool.query(`
      SELECT mr.*, b.id as booking_id, u.first_name, u.last_name 
      FROM modification_requests mr 
      LEFT JOIN bookings b ON mr.booking_id = b.id 
      LEFT JOIN users u ON mr.requested_by = u.id 
      ORDER BY mr.created_at DESC
    `);
    
    // Parser les changements JSON si nécessaire
    const parsedModifications = modifications.map(m => ({
      ...m,
      changes: typeof m.changes === 'string' ? JSON.parse(m.changes) : m.changes
    }));

    res.json(parsedModifications);
  } catch (error) {
    console.error('Erreur récupération modifications:', error);
    res.status(500).json({ error: 'Erreur lors de la récupération des modifications' });
  }
});

// Mettre à jour le statut d'une demande de modification
router.put('/modifications/:id/status', async (req, res) => {
  try {
    const { status, rejectionReason } = req.body;

    await pool.query(
      'UPDATE modification_requests SET status = ?, rejection_reason = ? WHERE id = ?',
      [status, rejectionReason || null, req.params.id]
    );

    res.json({ success: true });
  } catch (error) {
    console.error('Erreur mise à jour statut modification:', error);
    res.status(500).json({ error: 'Erreur lors de la mise à jour du statut' });
  }
});

// Récupérer les demandes de modification d'un utilisateur
router.get('/modifications/user/:userId', async (req, res) => {
  try {
    const [modifications] = await pool.query(`
      SELECT mr.*, b.status as booking_status, c.brand, c.model 
      FROM modification_requests mr 
      LEFT JOIN bookings b ON mr.booking_id = b.id 
      LEFT JOIN cars c ON b.car_id = c.id 
      WHERE mr.requested_by = ? OR b.user_id = ?
      ORDER BY mr.created_at DESC
    `, [req.params.userId, req.params.userId]);
    
    // Parser les changements JSON si nécessaire
    const parsedModifications = modifications.map(m => ({
      ...m,
      changes: typeof m.changes === 'string' ? JSON.parse(m.changes) : m.changes
    }));

    res.json(parsedModifications);
  } catch (error) {
    console.error('Erreur récupération modifications utilisateur:', error);
    res.status(500).json({ error: 'Erreur lors de la récupération des modifications' });
  }
});

// Supprimer une réservation
router.delete('/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM bookings WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (error) {
    console.error('Erreur suppression réservation:', error);
    res.status(500).json({ error: 'Erreur lors de la suppression de la réservation' });
  }
});

module.exports = router;
