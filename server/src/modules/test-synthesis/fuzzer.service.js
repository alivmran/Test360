/**
 * Stage 3A: Deterministic Boundary-Value Analysis (BVA) & Equivalence Partitioning (EP) Fuzzer
 * Dynamically generates typed test cases from Babel AST route contracts & Mongoose schemas.
 */

const VALID_OBJECT_ID = '65f8a1e94f1b2c001a4e8d11';
const NON_EXISTENT_OBJECT_ID = '000000000000000000000000';
const MALFORMED_OBJECT_ID = 'invalid-object-id-123';

export class FuzzerService {
  /**
   * Generate a realistic valid sample value for a single schema field
   */
  static sampleValueForField(field) {
    const name = (field.name || '').toLowerCase();
    const type = (field.type || 'String').toLowerCase();

    if (Array.isArray(field.enum) && field.enum.length > 0) {
      return field.enum[0];
    }

    if (field.default !== undefined && field.default !== '') {
      return field.default;
    }

    if (type === 'number') {
      if (typeof field.min === 'number') return field.min + 1;
      if (name.includes('price') || name.includes('amount') || name.includes('total')) return 49.99;
      if (name.includes('qty') || name.includes('quantity') || name.includes('stock') || name.includes('count')) return 2;
      if (name.includes('rating')) return 5;
      return 10;
    }

    if (type === 'boolean') return true;
    if (type === 'date') return '2026-12-01T10:00:00.000Z';
    if (type === 'objectid' || field.ref) return VALID_OBJECT_ID;

    if (type === 'array') {
      if (name.includes('item')) {
        return [{ sku: 'SKU-1001', productId: VALID_OBJECT_ID, quantity: 2, price: 29.99 }];
      }
      if (field.itemType?.toLowerCase() === 'number') return [1, 2];
      return ['sample-item'];
    }

    if (type === 'object') {
      return { key: 'value' };
    }

    // String heuristics based on field name
    if (name.includes('email')) return 'qa.tester@test360.dev';
    if (name.includes('password')) return 'SecurePass#2026!';
    if (name.includes('phone')) return '+923001234567';
    if (name.includes('sku')) return 'SKU-TEST-001';
    if (name.includes('ordernumber')) return 'ORD-2026-0001';
    if (name.includes('date')) return '2026-12-15';
    if (name.includes('time')) return '18:00';
    if (name.includes('code') || name.includes('coupon')) return 'WINTER2026';
    if (name.includes('name') || name.includes('title')) return 'Test360 Sample Item';
    if (name.includes('status')) return 'active';

    const minLen = typeof field.minLength === 'number' ? field.minLength : 4;
    return 'sample_value'.padEnd(minLen, 'x');
  }

  /**
   * Build a valid baseline JSON payload from Mongoose fields + handler req.body fields
   */
  static buildValidPayload(fields = [], handlerBodyFields = []) {
    const payload = {};
    const fieldMap = new Map(fields.map((f) => [f.name, f]));

    // Include required schema fields first
    for (const f of fields) {
      if (f.required || handlerBodyFields.includes(f.name)) {
        payload[f.name] = this.sampleValueForField(f);
      }
    }

    // Include any req.body fields referenced in the controller/route handler
    for (const bodyField of handlerBodyFields) {
      if (payload[bodyField] === undefined) {
        const schemaField = fieldMap.get(bodyField);
        payload[bodyField] = schemaField
          ? this.sampleValueForField(schemaField)
          : this.sampleValueForField({ name: bodyField, type: bodyField.toLowerCase().includes('items') ? 'Array' : 'String' });
      }
    }

    // Ensure at least one field for write endpoints if schema had no required flags
    if (Object.keys(payload).length === 0 && fields.length > 0) {
      for (const f of fields.slice(0, 3)) {
        payload[f.name] = this.sampleValueForField(f);
      }
    }

    return payload;
  }

  /**
   * Substitute Express route params (e.g. /api/orders/:id -> /api/orders/65f8a...)
   */
  static resolvePathWithParams(routePath, paramValue = VALID_OBJECT_ID) {
    return routePath.replace(/:([A-Za-z0-9_]+)/g, () => paramValue);
  }

  /**
   * Match a route node to its most relevant Mongoose schema fields
   */
  static resolveSchemaFieldsForRoute(routeNode, modelsByName) {
    const fields = [];
    const seen = new Set();

    const addFields = (schemaFields = []) => {
      for (const f of schemaFields) {
        if (f?.name && !seen.has(f.name)) {
          seen.add(f.name);
          fields.push(f);
        }
      }
    };

    // 1. Direct relatedModels linked by AST dependency graph
    for (const modelName of routeNode.relatedModels || []) {
      const m = modelsByName.get(modelName.toLowerCase());
      if (m) addFields(m);
    }

    // 2. Fuzzy match by route filename (e.g. orderRoutes -> Order)
    if (fields.length === 0) {
      const base = (routeNode.label || '')
        .replace(/routes?\.[^.]+$/i, '')
        .replace(/\.[^.]+$/i, '')
        .toLowerCase();
      for (const [modelKey, schemaFields] of modelsByName.entries()) {
        if (base && (modelKey.includes(base) || base.includes(modelKey))) {
          addFields(schemaFields);
        }
      }
    }

    return fields;
  }

  /**
   * Generate deterministic BVA/EP test cases for an entire AST Call Graph
   */
  static generateFromAstGraph(astGraph, options = {}) {
    const { maxRoutes = 12, maxCasesPerRoute = 5 } = options;
    const nodes = astGraph?.nodes || [];

    // Collect Mongoose models map
    const modelsByName = new Map();
    for (const node of nodes) {
      const schemaFields = node.mongooseSchema?.fields || node.mongooseFields || [];
      if (schemaFields.length > 0) {
        const modelName = (
          node.mongooseSchema?.modelName ||
          node.label?.replace(/\.[^/.]+$/, '') ||
          node.id
        ).toLowerCase();
        modelsByName.set(modelName, schemaFields);
      }
    }

    // Collect route nodes (prioritize MODIFIED_IN_PR and IN_BLAST_RADIUS)
    const routeNodes = nodes
      .filter((n) => Array.isArray(n.httpEndpoints) && n.httpEndpoints.length > 0)
      .sort((a, b) => {
        const rank = { MODIFIED_IN_PR: 0, IN_BLAST_RADIUS: 1, SKIPPED: 2 };
        return (rank[a.category] ?? 2) - (rank[b.category] ?? 2);
      });

    const allTestCases = [];
    const structuredRoutes = [];
    let tcCounter = 1;
    let processedRoutes = 0;

    for (const routeNode of routeNodes) {
      const schemaFields = this.resolveSchemaFieldsForRoute(routeNode, modelsByName);

      for (const ep of routeNode.httpEndpoints) {
        if (processedRoutes >= maxRoutes) break;
        processedRoutes++;

        const verb = (ep.verb || 'GET').toUpperCase();
        const endpoint = ep.fullPath || ep.path || '/';
        const handler = ep.handler || {};
        const handlerBodyFields = handler.bodyFields || [];
        const statusCodes = handler.statusCodes || [];
        const requiresAuth = Boolean(ep.requiresAuth || handler.usesReqUser);
        const pathParams = ep.pathParams || (endpoint.match(/:([A-Za-z0-9_]+)/g) || []).map((p) => p.slice(1));
        const isWrite = ['POST', 'PUT', 'PATCH'].includes(verb);

        const defaultAuthHeaders = requiresAuth
          ? { Authorization: 'Bearer test360_valid_jwt_token' }
          : {};

        const validPayload = isWrite ? this.buildValidPayload(schemaFields, handlerBodyFields) : undefined;
        const happyStatus =
          verb === 'POST'
            ? statusCodes.includes(201)
              ? 201
              : statusCodes.includes(200)
              ? 200
              : 201
            : 200;

        const routeCases = [];
        const pushCase = ({
          partition,
          partitionRule,
          field,
          injectedValue,
          payload,
          headers,
          expectedHttp,
          rationale,
          resolvedEndpoint,
        }) => {
          if (routeCases.length >= maxCasesPerRoute) return;
          const id = `TC-${String(tcCounter++).padStart(2, '0')}`;
          const targetEndpoint = resolvedEndpoint || this.resolvePathWithParams(endpoint, VALID_OBJECT_ID);

          const flatCase = {
            id,
            generator: 'BVA/EP Fuzzer',
            targetRoute: `${verb} ${endpoint}`,
            resolvedPath: targetEndpoint,
            httpVerb: verb,
            partition,
            partitionRule,
            field,
            injectedValue,
            payload: payload ?? {},
            headers: headers ?? defaultAuthHeaders,
            expectedStatus: expectedHttp,
            zodValidation: 'VALIDATED',
            executionTier: 'API',
            rationale,
          };

          allTestCases.push(flatCase);
          routeCases.push({
            id,
            partition,
            field,
            injectedValue,
            payload: payload ?? {},
            headers: headers ?? defaultAuthHeaders,
            expectedHttp,
            zodVerified: true,
            generator: 'BVA/EP Fuzzer',
            rationale,
            resolvedPath: targetEndpoint,
          });
        };

        // 1. Happy Path Equivalence Partition
        pushCase({
          partition: 'valid_equivalence',
          partitionRule: `Equivalence valid: Standard ${verb} request to ${endpoint}`,
          payload: validPayload,
          headers: defaultAuthHeaders,
          expectedHttp: happyStatus,
          rationale: `Verifies ${ep.handlerName || 'route handler'} succeeds with valid inputs and returns HTTP ${happyStatus}.`,
        });

        // 2. Auth Guard Partition
        if (requiresAuth) {
          pushCase({
            partition: 'security_missing_auth',
            partitionRule: 'Security: Missing Authorization header on protected route',
            field: 'headers.authorization',
            injectedValue: null,
            payload: validPayload,
            headers: {},
            expectedHttp: 401,
            rationale: `Protected by middleware (${(ep.middlewares || []).join(', ') || 'auth'}); must reject unauthenticated requests with 401.`,
          });
        }

        // 3. Path Parameter Boundary (Malformed / Non-existent ID)
        if (pathParams.length > 0) {
          const hasNotFoundGuard = (handler.guards || []).some((g) => g.kind === 'not-found');
          if (hasNotFoundGuard) {
            pushCase({
              partition: 'boundary_not_found_id',
              partitionRule: `Boundary: Non-existent :${pathParams[0]} ObjectId`,
              field: `params.${pathParams[0]}`,
              injectedValue: NON_EXISTENT_OBJECT_ID,
              resolvedEndpoint: this.resolvePathWithParams(endpoint, NON_EXISTENT_OBJECT_ID),
              payload: validPayload,
              headers: defaultAuthHeaders,
              expectedHttp: 404,
              rationale: `Controller checks for missing record and must return 404 Not Found.`,
            });
          } else {
            pushCase({
              partition: 'boundary_malformed_id',
              partitionRule: `Boundary: Malformed :${pathParams[0]} parameter`,
              field: `params.${pathParams[0]}`,
              injectedValue: MALFORMED_OBJECT_ID,
              resolvedEndpoint: this.resolvePathWithParams(endpoint, MALFORMED_OBJECT_ID),
              payload: validPayload,
              headers: defaultAuthHeaders,
              expectedHttp: 400,
              rationale: `Malformed identifier must be rejected instead of triggering an unhandled cast error.`,
            });
          }
        }

        // 4. Write-Endpoint BVA / EP Partitions
        if (isWrite) {
          // 4a. Controller validation guard
          const validationGuard = (handler.guards || []).find((g) => g.kind === 'validation');
          if (validationGuard && validationGuard.fields?.length > 0) {
            const guardedField = validationGuard.fields[0];
            const badPayload = { ...validPayload };
            badPayload[guardedField] = Array.isArray(badPayload[guardedField]) ? [] : '';
            pushCase({
              partition: 'boundary_guard_empty',
              partitionRule: `Boundary min: ${guardedField} empty/missing (guarded in handler)`,
              field: guardedField,
              injectedValue: badPayload[guardedField],
              payload: badPayload,
              headers: defaultAuthHeaders,
              expectedHttp: validationGuard.status || 400,
              rationale: `Handler explicitly validates '${guardedField}' and rejects invalid values with HTTP ${validationGuard.status || 400}.`,
            });
          } else if (Object.keys(validPayload || {}).length > 0) {
            // 4b. Empty payload partition
            pushCase({
              partition: 'boundary_empty_payload',
              partitionRule: 'Boundary min: Empty request body {}',
              field: 'body',
              injectedValue: {},
              payload: {},
              headers: defaultAuthHeaders,
              expectedHttp: 400,
              rationale: 'Empty payload must fail validation before persisting to MongoDB.',
            });
          }

          // 4c. Numeric BVA (min - 1 / negative)
          const numericField = schemaFields.find((f) => (f.type || '').toLowerCase() === 'number');
          if (numericField && validPayload) {
            const negValue = typeof numericField.min === 'number' ? numericField.min - 1 : -1;
            pushCase({
              partition: 'boundary_min_minus_one',
              partitionRule: `Boundary min-1: ${numericField.name} = ${negValue}`,
              field: numericField.name,
              injectedValue: negValue,
              payload: { ...validPayload, [numericField.name]: negValue },
              headers: defaultAuthHeaders,
              expectedHttp: 400,
              rationale: `Negative or below-minimum value for '${numericField.name}' must be rejected.`,
            });
          }

          // 4d. Enum invalid equivalence partition
          const enumField = schemaFields.find((f) => Array.isArray(f.enum) && f.enum.length > 0);
          if (enumField && validPayload) {
            pushCase({
              partition: 'equivalence_invalid_enum',
              partitionRule: `Equivalence invalid: ${enumField.name} outside allowed enum [${enumField.enum.join(', ')}]`,
              field: enumField.name,
              injectedValue: '__INVALID_ENUM__',
              payload: { ...validPayload, [enumField.name]: '__INVALID_ENUM__' },
              headers: defaultAuthHeaders,
              expectedHttp: 400,
              rationale: `Mongoose enum validator on '${enumField.name}' must reject unlisted values.`,
            });
          }
        }

        structuredRoutes.push({
          endpoint,
          method: verb,
          handlerName: ep.handlerName || 'anonymousHandler',
          sourceFile: routeNode.filePath,
          requiresAuth,
          testCases: routeCases,
        });
      }
    }

    return {
      testCases: allTestCases,
      routes: structuredRoutes,
      stats: {
        routesAnalyzed: structuredRoutes.length,
        totalCasesGenerated: allTestCases.length,
        modelsUsed: modelsByName.size,
      },
    };
  }
}
