const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { createRequire } = require('module');

async function simulate(totalPrice) {
  let handler;
  const calls = [];
  const connection = {
    beginTransaction: async () => calls.push('begin'),
    rollback: async () => calls.push('rollback'),
    commit: async () => calls.push('commit'),
    release: () => calls.push('release'),
    query: async (sql, values) => {
      calls.push({ sql, values });
      if (sql.includes('FROM cars')) return [[{ price_per_day: 70, has_promo: 1, promo_type: 'percentage', promo_value: 35 }]];
      if (sql.includes('FROM settings')) return [[]];
      if (sql.includes('FROM promo_codes')) return [[{ id: 3, is_active: 1, discount_type: 'percentage', discount_value: 10, current_uses: 0, max_uses: 2 }]];
      if (sql.includes('INSERT INTO bookings')) return [{ insertId: 42 }];
      return [{ affectedRows: 1 }];
    },
  };
  const router = new Proxy({}, { get: (_, method) => (route, fn) => { if (method === 'post' && route === '/') handler = fn; } });
  const file = path.resolve(__dirname, '../routes/bookings.js');
  const realRequire = createRequire(file);
  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    require: name => name === 'express' ? { Router: () => router } : name === '../config/database' ? { getConnection: async () => connection } : name === 'node-mailjet' ? class {} : realRequire(name),
    module: { exports: {} }, process, console,
  }, { filename: file });
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handler({ body: { carId: 4, userId: null, startDate: '2026-11-02', endDate: '2026-11-04', totalPrice, promoCode: 'TEST10' } }, response);
  return { calls, response };
}

test('réservation : total calculé côté serveur et quota dans la même transaction', async () => {
  const { calls, response } = await simulate(81.9);
  assert.equal(response.statusCode, 201);
  assert.equal(calls.find(call => call.sql?.includes('INSERT INTO bookings')).values[6], 81.9);
  assert.ok(calls.some(call => call.sql?.includes('FOR UPDATE')));
  assert.ok(calls.includes('commit'));
  assert.equal(calls[calls.length - 1], 'release');
});

test('réservation : prix périmé refusé, transaction annulée sans réservation', async () => {
  const { calls, response } = await simulate(140);
  assert.equal(response.statusCode, 409);
  assert.equal(response.body.totalPrice, 81.9);
  assert.ok(calls.includes('rollback'));
  assert.ok(!calls.some(call => call.sql?.includes('INSERT INTO bookings')));
  assert.ok(!calls.includes('commit'));
});

function loadBookingsRouter({ poolMock, mailjetPayloads, envOverrides = {} }) {
  const handlers = {};
  const router = new Proxy({}, {
    get: (_, method) => (route, fn) => {
      handlers[`${String(method).toUpperCase()} ${route}`] = fn;
    },
  });
  const file = path.resolve(__dirname, '../routes/bookings.js');
  const realRequire = createRequire(file);
  const envProxy = { ...process.env, ...envOverrides };

  class MockMailjet {
    post() {
      return {
        request: async (payload) => {
          mailjetPayloads.push(payload);
          return { body: { Messages: [{ Status: 'success' }] } };
        },
      };
    }
  }

  vm.runInNewContext(fs.readFileSync(file, 'utf8'), {
    require: (name) => {
      if (name === 'express') return { Router: () => router };
      if (name === '../config/database') return poolMock;
      if (name === 'node-mailjet') return MockMailjet;
      return realRequire(name);
    },
    module: { exports: {} },
    process: { ...process, env: envProxy },
    console,
  }, { filename: file });

  return handlers;
}

test('nouvelle réservation : envoie un mail de confirmation au client ET une notification au propriétaire', async () => {
  const mailjetPayloads = [];
  const connection = {
    beginTransaction: async () => {},
    rollback: async () => {},
    commit: async () => {},
    release: () => {},
    query: async (sql) => {
      if (sql.includes('FROM cars')) return [[{ price_per_day: 70, has_promo: 0 }]];
      if (sql.includes('FROM settings')) return [[]];
      if (sql.includes('INSERT INTO bookings')) return [{ insertId: 99 }];
      return [{ affectedRows: 1 }];
    },
  };
  const poolMock = {
    getConnection: async () => connection,
    query: async (sql, values) => {
      if (sql.includes('FROM cars')) return [[{ brand: 'Renault', model: 'Clio V', tag: 'Hybride', caution_amount: 1000 }]];
      if (sql.includes('FROM users')) return [[{ first_name: 'Jean', last_name: 'Dupont', email: 'jean@example.com', phone: '0612345678' }]];
      if (sql.includes('FROM settings')) return [[]];
      return [[]];
    },
  };

  const handlers = loadBookingsRouter({
    poolMock,
    mailjetPayloads,
    envOverrides: { MJ_APIKEY_PUBLIC: 'pub-test', MJ_APIKEY_PRIVATE: 'priv-test', OWNER_NOTIFICATION_EMAIL: '' },
  });

  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handlers['POST /']({
    body: {
      carId: 4,
      userId: 12,
      startDate: '2026-11-02',
      endDate: '2026-11-04',
      pickupLocation: 'Sur place',
      returnLocation: 'Sur place',
      pickupTime: '10:00',
      dropoffTime: '18:00',
      notes: 'Arrivée à 10h',
      totalPrice: 140,
    },
  }, response);

  await new Promise((resolve) => setTimeout(resolve, 20));

  assert.equal(response.statusCode, 201);
  assert.equal(mailjetPayloads.length, 2);

  const clientMsg = mailjetPayloads[0].Messages[0];
  assert.equal(clientMsg.To[0].Email, 'jean@example.com');
  assert.equal(clientMsg.To[0].Name, 'Jean Dupont');
  assert.equal(clientMsg.TemplateID, 7976373);

  const ownerMsg = mailjetPayloads[1].Messages[0];
  assert.equal(ownerMsg.From.Email, 'quentix05@gmail.com');
  assert.equal(ownerMsg.To[0].Email, 'choptalocservice@gmail.com');
  assert.equal(ownerMsg.To[0].Name, 'Clarence Ntone');
  assert.match(ownerMsg.Subject, /Nouvelle demande de réservation #99/);
  assert.match(ownerMsg.HTMLPart, /une nouvelle demande de réservation a été émise sur le site/i);
  assert.match(ownerMsg.HTMLPart, /Jean Dupont/);
  assert.match(ownerMsg.HTMLPart, /0612345678/);
  assert.match(ownerMsg.HTMLPart, /140€/);
});

test('statistiques mensuelles : exclusion du propriétaire Clarence Ntone (choptalocservice@gmail.com)', async () => {
  const queries = [];
  const poolMock = {
    query: async (sql, values = []) => {
      queries.push({ sql, values });
      if (sql.includes('FROM settings') && values[0] === 'exclude_owner_from_stats') {
        return [[{ value: 'true' }]];
      }
      if (sql.includes('DATE_FORMAT(b.start_date')) {
        return [[{
          month_key: '2026-11',
          year: 2026,
          month_num: 11,
          total_bookings: 3,
          confirmed_count: 2,
          pending_count: 1,
          cancelled_count: 0,
          revenue: '450.00',
        }]];
      }
      if (sql.includes('GROUP BY b.status')) {
        return [[
          { status: 'confirmed', count: 2 },
          { status: 'pending', count: 1 },
        ]];
      }
      if (sql.includes('SELECT') && sql.includes('b.car_id')) {
        return [[
          { car_id: 4, start_date: '2026-12-10', end_date: '2026-12-12', total_price: '450.00' },
        ]];
      }
      if (sql.includes('INNER JOIN users u')) {
        return [[{ total_bookings: 2, confirmed_count: 1, revenue: '300.00' }]];
      }
      return [[]];
    },
  };

  const handlers = loadBookingsRouter({ poolMock, mailjetPayloads: [] });
  const response = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };

  await handlers['GET /stats/monthly']({ query: {} }, response);

  assert.equal(response.statusCode, 200);
  assert.equal(response.body.excludeOwner, true);
  assert.equal(response.body.ownerEmail, 'choptalocservice@gmail.com');
  assert.equal(response.body.ownerName, 'Clarence Ntone');
  assert.equal(response.body.totals.revenue, 450);
  assert.deepEqual({ ...response.body.ownerSummary }, { totalBookings: 2, confirmedCount: 1, revenue: 300 });
  assert.deepEqual({ ...response.body.statusCounts }, { pending: 1, confirmed: 2, cancelled: 0, completed: 0 });
  assert.equal(response.body.vehicleStats['4'].revenue, 450);

  const monthlyQuery = queries.find(q => q.sql.includes('DATE_FORMAT(b.start_date'));
  assert.ok(monthlyQuery.sql.includes('u.email IS NULL OR LOWER(TRIM(u.email)) != LOWER(TRIM(?))'));
  assert.deepEqual([...monthlyQuery.values], ['choptalocservice@gmail.com']);

  // Vérifier aussi avec excludeOwner=false explicite
  queries.length = 0;
  const responseInclude = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json(body) { this.body = body; return this; } };
  await handlers['GET /stats/monthly']({ query: { excludeOwner: 'false' } }, responseInclude);
  assert.equal(responseInclude.body.excludeOwner, false);
  const monthlyQueryInclude = queries.find(q => q.sql.includes('DATE_FORMAT(b.start_date'));
  assert.ok(!monthlyQueryInclude.sql.includes('!= LOWER(TRIM(?))'));
  assert.deepEqual([...monthlyQueryInclude.values], []);
});
