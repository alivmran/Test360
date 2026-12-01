import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { AstService } from '../src/modules/ast-analysis/ast.service.js';
import { FuzzerService } from '../src/modules/test-synthesis/fuzzer.service.js';
import { SlmService } from '../src/modules/test-synthesis/slm.service.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_ROOT = path.resolve(__dirname, '../..');
const OUTPUT_DIR = path.join(PROJECT_ROOT, 'slm', 'dataset');

/**
 * Diverse Express.js + Mongoose route/schema archetypes used to augment disk-scanned
 * routes so the QLoRA training dataset covers realistic REST API patterns.
 */
const ARCHETYPES = [
  {
    domain: 'auth',
    routes: [
      { method: 'POST', endpoint: '/api/auth/register', handlerName: 'registerUser', requiresAuth: false },
      { method: 'POST', endpoint: '/api/auth/login', handlerName: 'loginUser', requiresAuth: false },
      { method: 'POST', endpoint: '/api/auth/verify-email', handlerName: 'verifyEmailOtp', requiresAuth: false },
      { method: 'GET', endpoint: '/api/auth/me', handlerName: 'getCurrentUser', requiresAuth: true },
      { method: 'PUT', endpoint: '/api/auth/profile/:id', handlerName: 'updateProfile', requiresAuth: true },
    ],
    fields: [
      { name: 'name', type: 'String', required: true, minLength: 2 },
      { name: 'email', type: 'String', required: true, unique: true },
      { name: 'password', type: 'String', required: true, minLength: 8 },
      { name: 'role', type: 'String', required: false, enum: ['user', 'manager', 'admin'] },
    ],
  },
  {
    domain: 'orders',
    routes: [
      { method: 'POST', endpoint: '/api/orders', handlerName: 'createOrder', requiresAuth: true },
      { method: 'GET', endpoint: '/api/orders/:id', handlerName: 'getOrderById', requiresAuth: true },
      { method: 'PUT', endpoint: '/api/orders/:id/status', handlerName: 'updateOrderStatus', requiresAuth: true },
      { method: 'DELETE', endpoint: '/api/orders/:id', handlerName: 'cancelOrder', requiresAuth: true },
    ],
    fields: [
      { name: 'orderNumber', type: 'String', required: true },
      { name: 'customerEmail', type: 'String', required: true },
      { name: 'totalAmount', type: 'Number', required: true, min: 0 },
      { name: 'status', type: 'String', required: false, enum: ['pending', 'paid', 'shipped', 'cancelled'] },
      { name: 'items', type: 'Array', required: true },
    ],
  },
  {
    domain: 'products',
    routes: [
      { method: 'POST', endpoint: '/api/products', handlerName: 'createProduct', requiresAuth: true },
      { method: 'GET', endpoint: '/api/products', handlerName: 'listProducts', requiresAuth: false },
      { method: 'GET', endpoint: '/api/products/:id', handlerName: 'getProduct', requiresAuth: false },
      { method: 'PATCH', endpoint: '/api/products/:id/stock', handlerName: 'adjustStock', requiresAuth: true },
      { method: 'DELETE', endpoint: '/api/products/:id', handlerName: 'deleteProduct', requiresAuth: true },
    ],
    fields: [
      { name: 'sku', type: 'String', required: true, unique: true },
      { name: 'title', type: 'String', required: true },
      { name: 'price', type: 'Number', required: true, min: 0 },
      { name: 'stockCount', type: 'Number', required: true, min: 0 },
      { name: 'category', type: 'String', required: false, enum: ['electronics', 'apparel', 'home', 'general'] },
    ],
  },
  {
    domain: 'bookings',
    routes: [
      { method: 'POST', endpoint: '/api/bookings', handlerName: 'createBooking', requiresAuth: true },
      { method: 'GET', endpoint: '/api/bookings/availability', handlerName: 'checkAvailability', requiresAuth: false },
      { method: 'PUT', endpoint: '/api/bookings/:id/reschedule', handlerName: 'rescheduleBooking', requiresAuth: true },
      { method: 'PATCH', endpoint: '/api/bookings/:id/status', handlerName: 'updateBookingStatus', requiresAuth: true },
      { method: 'DELETE', endpoint: '/api/bookings/:id', handlerName: 'cancelBooking', requiresAuth: true },
    ],
    fields: [
      { name: 'courtId', type: 'ObjectId', required: true, ref: 'Court' },
      { name: 'date', type: 'String', required: true },
      { name: 'startTime', type: 'String', required: true },
      { name: 'endTime', type: 'String', required: true },
      { name: 'totalPrice', type: 'Number', required: true, min: 0 },
      { name: 'status', type: 'String', required: false, enum: ['Pending', 'Approved', 'Rejected', 'Canceled'] },
    ],
  },
  {
    domain: 'payments',
    routes: [
      { method: 'POST', endpoint: '/api/payments/charge', handlerName: 'chargePayment', requiresAuth: true },
      { method: 'POST', endpoint: '/api/payments/:id/refund', handlerName: 'refundPayment', requiresAuth: true },
      { method: 'GET', endpoint: '/api/payments/:id', handlerName: 'getPaymentReceipt', requiresAuth: true },
    ],
    fields: [
      { name: 'orderId', type: 'ObjectId', required: true, ref: 'Order' },
      { name: 'amount', type: 'Number', required: true, min: 1 },
      { name: 'currency', type: 'String', required: true, enum: ['USD', 'PKR', 'EUR', 'GBP'] },
      { name: 'idempotencyKey', type: 'String', required: true },
    ],
  },
  {
    domain: 'reviews',
    routes: [
      { method: 'POST', endpoint: '/api/items/:id/reviews', handlerName: 'addReview', requiresAuth: true },
      { method: 'GET', endpoint: '/api/items/:id/reviews', handlerName: 'listReviews', requiresAuth: false },
      { method: 'DELETE', endpoint: '/api/reviews/:id', handlerName: 'deleteReview', requiresAuth: true },
    ],
    fields: [
      { name: 'rating', type: 'Number', required: true, min: 1, max: 5 },
      { name: 'comment', type: 'String', required: true, minLength: 5 },
      { name: 'userId', type: 'ObjectId', required: true, ref: 'User' },
    ],
  },
  {
    domain: 'tickets',
    routes: [
      { method: 'POST', endpoint: '/api/tickets', handlerName: 'openTicket', requiresAuth: true },
      { method: 'GET', endpoint: '/api/tickets/:id', handlerName: 'getTicket', requiresAuth: true },
      { method: 'PUT', endpoint: '/api/tickets/:id', handlerName: 'updateTicket', requiresAuth: true },
      { method: 'POST', endpoint: '/api/tickets/:id/comments', handlerName: 'postTicketComment', requiresAuth: true },
    ],
    fields: [
      { name: 'subject', type: 'String', required: true, minLength: 3 },
      { name: 'description', type: 'String', required: true },
      { name: 'priority', type: 'String', required: false, enum: ['low', 'medium', 'high', 'critical'] },
      { name: 'status', type: 'String', required: false, enum: ['open', 'in_progress', 'resolved', 'closed'] },
    ],
  },
];

const buildTrainingRecord = (routeContract, schemaFields) => {
  const prompt = SlmService.buildPrompt(routeContract, schemaFields);

  // Build rich ground-truth JSON output combining BVA + semantic cases
  const syntheticGraph = {
    nodes: [
      {
        id: 'routes-synthetic',
        label: `${routeContract.handlerName || 'route'}Routes.js`,
        layer: 'routes',
        category: 'MODIFIED_IN_PR',
        filePath: `src/routes/${routeContract.handlerName || 'route'}Routes.js`,
        relatedModels: ['TargetModel'],
        httpEndpoints: [
          {
            verb: routeContract.method,
            path: routeContract.endpoint,
            fullPath: routeContract.endpoint,
            handlerName: routeContract.handlerName || 'handler',
            requiresAuth: Boolean(routeContract.requiresAuth),
            middlewares: routeContract.requiresAuth ? ['verifyToken'] : [],
            pathParams: (routeContract.endpoint.match(/:([A-Za-z0-9_]+)/g) || []).map((p) => p.slice(1)),
          },
        ],
      },
      {
        id: 'models-TargetModel',
        label: 'TargetModel.js',
        layer: 'models',
        category: 'IN_BLAST_RADIUS',
        filePath: 'src/models/TargetModel.js',
        mongooseSchema: { modelName: 'TargetModel', collection: 'targetmodels', fields: schemaFields },
        mongooseFields: schemaFields,
      },
    ],
  };

  const bva = FuzzerService.generateFromAstGraph(syntheticGraph, { maxRoutes: 1, maxCasesPerRoute: 4 });
  const semantic = SlmService.buildSemanticFallback(routeContract, schemaFields);

  const combinedCases = [
    ...(bva.routes[0]?.testCases || []).map((tc) => ({
      partition: tc.partition,
      partitionRule: tc.rationale,
      field: tc.field || 'body',
      injectedValue: tc.injectedValue ?? null,
      payload: tc.payload ?? {},
      headers: tc.headers ?? {},
      expectedHttp: tc.expectedHttp,
      rationale: tc.rationale,
    })),
    ...semantic.map((tc) => ({
      partition: tc.partition,
      partitionRule: tc.partitionRule,
      field: tc.field || 'body',
      injectedValue: tc.injectedValue ?? null,
      payload: tc.payload ?? {},
      headers: tc.headers ?? {},
      expectedHttp: tc.expectedHttp,
      rationale: tc.rationale,
    })),
  ].slice(0, 5);

  const responseJson = JSON.stringify({ testCases: combinedCases });

  return {
    instruction:
      'Generate a strictly typed JSON test matrix (BVA, Equivalence Partitioning, and Security edge cases) for the provided Express.js route contract and Mongoose schema.',
    input: prompt,
    output: responseJson,
  };
};

function curateDataset() {
  fs.mkdirSync(OUTPUT_DIR, { recursive: true });
  const records = [];

  // 1. Scan real in-repo fixture (and any CLI-provided paths)
  const pathsToScan = [
    path.join(PROJECT_ROOT, 'server', 'test-fixtures', 'sample-express-api'),
    ...process.argv.slice(2).map((p) => path.resolve(p)),
  ].filter((p) => fs.existsSync(p));

  for (const dirPath of pathsToScan) {
    try {
      const graph = AstService.scanRepositoryOnDisk(dirPath);
      const schemaFields = graph.nodes.flatMap((n) => n.mongooseSchema?.fields || []);
      for (const node of graph.nodes) {
        for (const ep of node.httpEndpoints || []) {
          records.push(
            buildTrainingRecord(
              {
                method: ep.verb,
                endpoint: ep.fullPath || ep.path,
                handlerName: ep.handlerName,
                requiresAuth: ep.requiresAuth,
              },
              schemaFields
            )
          );
        }
      }
    } catch (err) {
      console.warn(`[Curator] Skipped ${dirPath}: ${err.message}`);
    }
  }

  // 2. Generate structured variations across archetypes (version prefixes, auth toggles)
  const prefixes = ['', '/v1', '/v2', '/internal'];
  for (const arch of ARCHETYPES) {
    for (const prefix of prefixes) {
      for (const route of arch.routes) {
        const prefixedEndpoint = `${prefix}${route.endpoint}`;
        records.push(
          buildTrainingRecord(
            {
              method: route.method,
              endpoint: prefixedEndpoint,
              handlerName: route.handlerName,
              requiresAuth: route.requiresAuth,
            },
            arch.fields
          )
        );

        // Auth-flipped variant for robustness
        records.push(
          buildTrainingRecord(
            {
              method: route.method,
              endpoint: prefixedEndpoint,
              handlerName: `${route.handlerName}Alt`,
              requiresAuth: !route.requiresAuth,
            },
            arch.fields
          )
        );
      }
    }
  }

  // Deterministic 90/10 train/val split
  const splitIdx = Math.floor(records.length * 0.9);
  const trainRecords = records.slice(0, splitIdx);
  const valRecords = records.slice(splitIdx);

  const trainPath = path.join(OUTPUT_DIR, 'train.jsonl');
  const valPath = path.join(OUTPUT_DIR, 'val.jsonl');

  fs.writeFileSync(trainPath, trainRecords.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf-8');
  fs.writeFileSync(valPath, valRecords.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf-8');

  console.log(`[Test360 Dataset Curator] Generated ${records.length} validated JSONL examples.`);
  console.log(`  -> Train set (${trainRecords.length}): ${trainPath}`);
  console.log(`  -> Val set   (${valRecords.length}): ${valPath}`);
}

curateDataset();
