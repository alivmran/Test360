import fs from 'fs';
import path from 'path';
import { parse } from '@babel/parser';
import traverseModule from '@babel/traverse';
import * as t from '@babel/types';
import { AstCallGraph } from './ast.model.js';
import { logger } from '../../shared/utils/logger.js';

const traverse = traverseModule.default || traverseModule;

const HTTP_VERBS = ['get', 'post', 'put', 'delete', 'patch', 'options', 'head'];
const ROUTER_OBJECT_PATTERN = /(router|routes?|app|api|server)$/i;
const AUTH_MIDDLEWARE_PATTERN =
  /(protect|auth|verify|token|jwt|admin|role|manager|guard|ensure|islogged|requireuser|passport|session)/i;
const FINDER_METHODS = [
  'findById',
  'findOne',
  'findByIdAndUpdate',
  'findByIdAndDelete',
  'findOneAndUpdate',
  'findOneAndDelete',
];
const IGNORED_DIRS = ['node_modules', '.git', 'dist', 'build', '.next', '.cache', 'coverage', 'tests', '__tests__', 'test', 'public', 'frontend', 'client'];
const SOURCE_EXTS = ['.js', '.mjs', '.cjs', '.ts', '.tsx'];

export const GRAPH_LAYERS = ['entry', 'routes', 'middlewares', 'controllers', 'services', 'models', 'shared'];

const LAYER_DIR_SEGMENTS = {
  routes: ['routes', 'route', 'router', 'routers'],
  middlewares: ['middleware', 'middlewares'],
  controllers: ['controllers', 'controller', 'handlers'],
  services: ['services', 'service'],
  models: ['models', 'model', 'schemas', 'schema', 'entities'],
  shared: ['utils', 'util', 'helpers', 'helper', 'lib', 'config', 'validators', 'constants'],
};

/* ------------------------------------------------------------------ */
/* Small AST helpers                                                   */
/* ------------------------------------------------------------------ */

const getPropKey = (prop) => {
  if (!prop || prop.computed) return null;
  if (t.isIdentifier(prop.key)) return prop.key.name;
  if (t.isStringLiteral(prop.key)) return prop.key.value;
  return null;
};

const literalValue = (node) => {
  if (!node) return undefined;
  if (t.isStringLiteral(node) || t.isNumericLiteral(node) || t.isBooleanLiteral(node)) return node.value;
  if (t.isNullLiteral(node)) return null;
  if (t.isTemplateLiteral(node) && node.expressions.length === 0) {
    return node.quasis.map((q) => q.value.cooked).join('');
  }
  if (t.isUnaryExpression(node, { operator: '-' }) && t.isNumericLiteral(node.argument)) {
    return -node.argument.value;
  }
  if (t.isArrayExpression(node)) {
    const values = node.elements.map((el) => literalValue(el));
    return values.every((v) => v !== undefined) ? values : undefined;
  }
  return undefined;
};

const memberChainName = (node) => {
  if (t.isIdentifier(node)) return node.name;
  if (t.isMemberExpression(node) && !node.computed && t.isIdentifier(node.property)) {
    const objectName = memberChainName(node.object);
    return objectName ? `${objectName}.${node.property.name}` : node.property.name;
  }
  return null;
};

const typeNameFromNode = (node) => {
  if (t.isIdentifier(node)) return node.name;
  if (t.isMemberExpression(node) && t.isIdentifier(node.property)) return node.property.name;
  if (t.isArrayExpression(node)) return 'Array';
  if (t.isObjectExpression(node)) return 'Object';
  return 'Mixed';
};

const isFunctionNode = (node) =>
  t.isArrowFunctionExpression(node) || t.isFunctionExpression(node) || t.isFunctionDeclaration(node);

const joinUrl = (prefix = '', routePath = '') => {
  const joined = `/${[prefix, routePath].map((p) => String(p || '').replace(/^\/+|\/+$/g, '')).filter(Boolean).join('/')}`;
  return joined === '' ? '/' : joined;
};

const stripExt = (p) => p.replace(/\.(m|c)?(j|t)sx?$/i, '');

/**
 * Extract a single Mongoose field definition (type, required, enum, bounds, ref)
 */
const parseSchemaField = (name, valueNode) => {
  const field = { name, type: 'String', required: false };

  if (t.isArrayExpression(valueNode)) {
    field.type = 'Array';
    const first = valueNode.elements[0];
    if (first && t.isObjectExpression(first)) {
      const inner = parseSchemaField(`${name}[]`, first);
      if (inner.type && inner.type !== 'Object') field.itemType = inner.type;
      if (inner.enum) field.enum = inner.enum;
      if (inner.ref) field.ref = inner.ref;
    } else if (first) {
      field.itemType = typeNameFromNode(first);
    }
    return field;
  }

  if (!t.isObjectExpression(valueNode)) {
    field.type = typeNameFromNode(valueNode);
    return field;
  }

  const props = valueNode.properties.filter((p) => t.isObjectProperty(p));
  const typeProp = props.find((p) => getPropKey(p) === 'type');
  if (!typeProp) {
    // Nested sub-document such as address: { city: String }
    field.type = 'Object';
    field.children = props.map((p) => getPropKey(p)).filter(Boolean);
    return field;
  }

  field.type = typeNameFromNode(typeProp.value);
  if (t.isArrayExpression(typeProp.value)) {
    field.type = 'Array';
    const first = typeProp.value.elements[0];
    if (first) field.itemType = typeNameFromNode(first);
  }

  for (const prop of props) {
    const key = getPropKey(prop);
    const value = literalValue(prop.value);
    switch (key) {
      case 'required':
        if (typeof value === 'boolean') field.required = value;
        else if (Array.isArray(value)) field.required = Boolean(value[0]);
        else if (prop.value) field.required = true;
        break;
      case 'enum':
        if (Array.isArray(value)) field.enum = value;
        else if (t.isObjectExpression(prop.value)) {
          const valuesProp = prop.value.properties.find((p) => getPropKey(p) === 'values');
          const enumValues = valuesProp ? literalValue(valuesProp.value) : undefined;
          if (Array.isArray(enumValues)) field.enum = enumValues;
        }
        break;
      case 'min':
      case 'max':
        if (typeof value === 'number') field[key] = value;
        else if (Array.isArray(value) && typeof value[0] === 'number') field[key] = value[0];
        break;
      case 'minlength':
      case 'minLength':
        if (typeof value === 'number') field.minLength = value;
        break;
      case 'maxlength':
      case 'maxLength':
        if (typeof value === 'number') field.maxLength = value;
        break;
      case 'ref':
        if (typeof value === 'string') field.ref = value;
        break;
      case 'unique':
        if (value === true) field.unique = true;
        break;
      case 'match':
        field.hasPattern = true;
        break;
      case 'default':
        if (value !== undefined) field.default = value;
        break;
      default:
        break;
    }
  }
  return field;
};

const parseSchemaObject = (objectNode) => {
  if (!t.isObjectExpression(objectNode)) return [];
  return objectNode.properties
    .filter((p) => t.isObjectProperty(p))
    .map((p) => {
      const name = getPropKey(p);
      return name ? parseSchemaField(name, p.value) : null;
    })
    .filter(Boolean);
};

/**
 * Analyse an Express handler function body: request body fields, params,
 * status codes and guard clauses (validation / not-found / permission).
 */
const analyzeHandlerFunction = (fnPath, name = 'inlineHandler') => {
  const params = fnPath.node.params || [];
  const reqIndex = params.length === 4 ? 1 : 0;
  const reqName = t.isIdentifier(params[reqIndex]) ? params[reqIndex].name : 'req';
  const resName = t.isIdentifier(params[reqIndex + 1]) ? params[reqIndex + 1].name : 'res';

  const info = {
    name,
    async: Boolean(fnPath.node.async),
    line: fnPath.node.loc?.start?.line || null,
    bodyFields: new Set(),
    paramFields: new Set(),
    queryFields: new Set(),
    headerFields: new Set(),
    statusCodes: new Set(),
    usesReqUser: false,
    guards: [],
  };

  const reqSection = (node) => {
    if (
      t.isMemberExpression(node) &&
      t.isIdentifier(node.object, { name: reqName }) &&
      !node.computed &&
      t.isIdentifier(node.property)
    ) {
      return node.property.name; // body | params | query | headers | user
    }
    return null;
  };

  const sectionSet = {
    body: info.bodyFields,
    params: info.paramFields,
    query: info.queryFields,
    headers: info.headerFields,
  };

  const finderVars = new Map();

  const findStatusInNode = (nodePath) => {
    let status = null;
    if (!nodePath || !nodePath.node) return null;
    nodePath.traverse({
      CallExpression(callPath) {
        if (status !== null) return;
        const callee = callPath.node.callee;
        if (
          t.isMemberExpression(callee) &&
          t.isIdentifier(callee.property) &&
          ['status', 'sendStatus'].includes(callee.property.name) &&
          t.isNumericLiteral(callPath.node.arguments[0])
        ) {
          status = callPath.node.arguments[0].value;
        }
      },
    });
    return status;
  };

  fnPath.traverse({
    VariableDeclarator(declPath) {
      const { id, init } = declPath.node;
      const section = reqSection(init);
      if (section && sectionSet[section] && t.isObjectPattern(id)) {
        id.properties.forEach((p) => {
          const key = t.isObjectProperty(p) ? getPropKey(p) : null;
          if (key) sectionSet[section].add(key);
        });
      }

      // const order = await Order.findById(...)
      if (t.isIdentifier(id)) {
        let call = t.isAwaitExpression(init) ? init.argument : init;
        while (t.isCallExpression(call) && t.isMemberExpression(call.callee)) {
          const callee = call.callee;
          if (t.isIdentifier(callee.property) && FINDER_METHODS.includes(callee.property.name) && t.isIdentifier(callee.object)) {
            finderVars.set(id.name, { model: callee.object.name, method: callee.property.name });
            break;
          }
          call = callee.object;
        }
      }
    },

    MemberExpression(memberPath) {
      const node = memberPath.node;
      const section = reqSection(node.object);
      if (section && sectionSet[section]) {
        if (!node.computed && t.isIdentifier(node.property)) sectionSet[section].add(node.property.name);
        else if (t.isStringLiteral(node.property)) sectionSet[section].add(node.property.value);
      }
      if (t.isIdentifier(node.object, { name: reqName }) && t.isIdentifier(node.property, { name: 'user' })) {
        info.usesReqUser = true;
      }
    },

    CallExpression(callPath) {
      const callee = callPath.node.callee;
      if (
        t.isMemberExpression(callee) &&
        t.isIdentifier(callee.property) &&
        ['status', 'sendStatus'].includes(callee.property.name) &&
        t.isNumericLiteral(callPath.node.arguments[0])
      ) {
        const rootName = memberChainName(callee.object)?.split('.')[0];
        if (rootName === resName || callee.property.name === 'status') {
          info.statusCodes.add(callPath.node.arguments[0].value);
        }
      }
    },

    IfStatement(ifPath) {
      const status = findStatusInNode(ifPath.get('consequent'));
      if (status === null) return;

      const referenced = new Set();
      let referencesUser = false;
      const notFoundVars = [];

      const scanTest = (testPath) => {
        if (testPath.isIdentifier()) referenced.add(testPath.node.name);
        testPath.traverse({
          Identifier(idPath) {
            const parent = idPath.parentPath;
            if (parent.isMemberExpression() && parent.node.property === idPath.node && !parent.node.computed) return;
            if (parent.isObjectProperty() && parent.node.key === idPath.node) return;
            referenced.add(idPath.node.name);
          },
          MemberExpression(mPath) {
            const section = reqSection(mPath.node.object);
            if (section === 'body' && t.isIdentifier(mPath.node.property)) referenced.add(mPath.node.property.name);
            if (t.isIdentifier(mPath.node.object, { name: reqName }) && t.isIdentifier(mPath.node.property, { name: 'user' })) {
              referencesUser = true;
            }
          },
          UnaryExpression(uPath) {
            if (uPath.node.operator === '!' && t.isIdentifier(uPath.node.argument) && finderVars.has(uPath.node.argument.name)) {
              notFoundVars.push(uPath.node.argument.name);
            }
          },
        });
        if (testPath.isUnaryExpression({ operator: '!' }) && t.isIdentifier(testPath.node.argument) && finderVars.has(testPath.node.argument.name)) {
          notFoundVars.push(testPath.node.argument.name);
        }
      };
      scanTest(ifPath.get('test'));

      const bodyFieldsInTest = [...referenced].filter((n) => info.bodyFields.has(n));
      if (notFoundVars.length && status === 404) {
        const finder = finderVars.get(notFoundVars[0]);
        info.guards.push({ kind: 'not-found', status, model: finder.model, method: finder.method, variable: notFoundVars[0] });
      } else if (bodyFieldsInTest.length && status >= 400 && status < 500) {
        info.guards.push({ kind: 'validation', status, fields: bodyFieldsInTest });
      } else if (referencesUser && (status === 401 || status === 403)) {
        info.guards.push({ kind: 'permission', status });
      } else if (status >= 400) {
        info.guards.push({ kind: 'guard', status });
      }
    },
  });

  return {
    name: info.name,
    async: info.async,
    line: info.line,
    bodyFields: [...info.bodyFields],
    paramFields: [...info.paramFields],
    queryFields: [...info.queryFields],
    headerFields: [...info.headerFields],
    statusCodes: [...info.statusCodes].sort((a, b) => a - b),
    usesReqUser: info.usesReqUser,
    guards: info.guards,
  };
};

const hasHandlerSignal = (fnInfo) =>
  fnInfo.bodyFields.length > 0 ||
  fnInfo.paramFields.length > 0 ||
  fnInfo.queryFields.length > 0 ||
  fnInfo.statusCodes.length > 0 ||
  fnInfo.usesReqUser;

/* ------------------------------------------------------------------ */
/* AST Service                                                         */
/* ------------------------------------------------------------------ */

export class AstService {
  /**
   * Retrieve cached AST Call Graph or generate fallback seed
   */
  static async getCallGraph(repository, commitSha) {
    const graph = await AstCallGraph.findOne({ repository }).sort({ updatedAt: -1 });
    if (graph) return graph;

    return {
      repository: repository || 'szabist-se/ecommerce-express-api',
      commitSha: commitSha || 'a4f91c28f93e921d',
      layers: GRAPH_LAYERS,
      nodes: [],
      edges: [],
      summary: {
        totalFilesTraversed: 0,
        routesImpacted: 0,
        modifiedFiles: [],
        blastRadiusFiles: [],
      },
    };
  }

  /**
   * Determine architectural layer from directory segments, file suffixes or repo conventions
   */
  static determineLayer(filePath, conventions = {}) {
    const normalized = filePath.replace(/\\/g, '/');
    const lower = normalized.toLowerCase();
    const segments = lower.split('/');
    const dirSegments = segments.slice(0, -1);
    const fileName = segments[segments.length - 1];

    // 1. Explicit repository conventions (e.g. src/api/routes)
    const conventionMap = {
      routes: conventions.routesDir,
      middlewares: conventions.middlewaresDir,
      controllers: conventions.controllersDir,
      services: conventions.servicesDir,
      models: conventions.modelsDir,
    };
    for (const [layer, dir] of Object.entries(conventionMap)) {
      if (!dir) continue;
      const cleanDir = dir.replace(/\\/g, '/').replace(/^\.\/|\/$/g, '').toLowerCase();
      if (cleanDir && (lower.startsWith(`${cleanDir}/`) || lower.includes(`/${cleanDir}/`))) return layer;
    }

    // 2. Directory segment names
    for (const [layer, names] of Object.entries(LAYER_DIR_SEGMENTS)) {
      if (dirSegments.some((seg) => names.includes(seg))) return layer;
    }

    // 3. File name suffixes (orderRoutes.js, authMiddleware.ts, ...)
    if (/routes?\.|router\./.test(fileName)) return 'routes';
    if (/middleware/.test(fileName)) return 'middlewares';
    if (/controller/.test(fileName)) return 'controllers';
    if (/service/.test(fileName)) return 'services';
    if (/model|schema/.test(fileName)) return 'models';

    return 'shared';
  }

  /**
   * Parse a single file AST: endpoints, middlewares, handlers, schemas, env keys, imports/exports, mounts
   */
  static analyzeFile(filePath, code, isModified = false, conventions = {}) {
    let layer = this.determineLayer(filePath, conventions);
    const exportsList = new Set();
    const imports = [];
    const httpEndpoints = [];
    const processEnvKeys = new Set();
    const functions = {};
    const mounts = [];
    const schemas = {};
    const modelRegistrations = [];
    const localBindings = {}; // identifier -> module source
    const routerLevelMiddlewares = [];
    const appInfo = { createsApp: false, exportsApp: false, listens: false, appVar: null };
    let usesEsm = false;
    let usesCjs = false;
    let anonymousSchemaCount = 0;
    const lines = (code || '').split('\n').length;

    const recordFunction = (fnPath, name) => {
      if (!name || functions[name]) return;
      const fnInfo = analyzeHandlerFunction(fnPath, name);
      if (hasHandlerSignal(fnInfo)) functions[name] = fnInfo;
    };

    const resolveRouteChainPath = (calleeObject) => {
      // router.route('/x').get(...).post(...)
      let node = calleeObject;
      while (t.isCallExpression(node) && t.isMemberExpression(node.callee)) {
        if (t.isIdentifier(node.callee.property, { name: 'route' }) && t.isStringLiteral(node.arguments[0])) {
          return node.arguments[0].value;
        }
        node = node.callee.object;
      }
      return null;
    };

    const middlewareName = (node) => {
      if (t.isIdentifier(node)) return node.name;
      if (t.isMemberExpression(node)) return memberChainName(node);
      if (t.isCallExpression(node)) return memberChainName(node.callee) || 'middlewareFactory';
      if (isFunctionNode(node)) return 'inlineMiddleware';
      return null;
    };

    try {
      const ext = path.extname(filePath).toLowerCase();
      const languagePlugins = ext === '.ts' ? ['typescript'] : ext === '.tsx' ? ['typescript', 'jsx'] : ['jsx'];
      const ast = parse(code, {
        sourceType: 'unambiguous',
        errorRecovery: true,
        plugins: [...languagePlugins, 'classProperties', 'decorators-legacy', 'exportDefaultFrom', 'topLevelAwait'],
      });

      traverse(ast, {
        ImportDeclaration(astPath) {
          usesEsm = true;
          const source = astPath.node.source.value;
          let defaultSpecifier = null;
          let namespaceSpecifier = null;
          const namedSpecifiers = [];
          const specifiers = astPath.node.specifiers.map((spec) => {
            if (spec.local?.name) localBindings[spec.local.name] = source;
            if (t.isImportDefaultSpecifier(spec)) {
              defaultSpecifier = spec.local.name;
              return spec.local.name || 'default';
            }
            if (t.isImportSpecifier(spec)) {
              const importedName = t.isIdentifier(spec.imported) ? spec.imported.name : spec.imported.value;
              namedSpecifiers.push(importedName);
              return importedName || spec.local.name || 'spec';
            }
            namespaceSpecifier = spec.local.name;
            return spec.local.name || '*';
          });
          imports.push({ source, specifiers, kind: 'esm', defaultSpecifier, namedSpecifiers, namespaceSpecifier });
        },

        ExportNamedDeclaration(astPath) {
          usesEsm = true;
          const decl = astPath.node.declaration;
          if (decl) {
            if (t.isFunctionDeclaration(decl) && decl.id) exportsList.add(decl.id.name);
            else if (t.isVariableDeclaration(decl)) {
              decl.declarations.forEach((d) => {
                if (t.isIdentifier(d.id)) exportsList.add(d.id.name);
              });
            } else if (t.isClassDeclaration(decl) && decl.id) exportsList.add(decl.id.name);
          }
          (astPath.node.specifiers || []).forEach((spec) => {
            if (t.isExportSpecifier(spec)) {
              exportsList.add(t.isIdentifier(spec.exported) ? spec.exported.name : spec.exported.value);
            }
          });
        },

        ExportDefaultDeclaration(astPath) {
          usesEsm = true;
          const decl = astPath.node.declaration;
          if (t.isIdentifier(decl)) {
            exportsList.add(decl.name);
            if (appInfo.appVar && decl.name === appInfo.appVar) appInfo.exportsApp = true;
          } else {
            exportsList.add('defaultExport');
          }
        },

        FunctionDeclaration(astPath) {
          if (astPath.node.id) recordFunction(astPath, astPath.node.id.name);
        },

        VariableDeclarator(astPath) {
          const { id, init } = astPath.node;
          if (!t.isIdentifier(id)) return;

          if (isFunctionNode(init)) {
            recordFunction(astPath.get('init'), id.name);
          }

          // const app = express() or const app = require('express')()
          if (
            t.isCallExpression(init) &&
            (t.isIdentifier(init.callee, { name: 'express' }) ||
              (t.isCallExpression(init.callee) &&
                t.isIdentifier(init.callee.callee, { name: 'require' }) &&
                t.isStringLiteral(init.callee.arguments[0], { value: 'express' })))
          ) {
            appInfo.createsApp = true;
            appInfo.appVar = id.name;
          }
        },

        AssignmentExpression(astPath) {
          const { left, right } = astPath.node;
          const leftName = memberChainName(left);
          if (!leftName) return;

          if (leftName === 'module.exports') {
            usesCjs = true;
            if (t.isIdentifier(right)) {
              exportsList.add(right.name);
              if (appInfo.appVar && right.name === appInfo.appVar) appInfo.exportsApp = true;
            } else if (t.isObjectExpression(right)) {
              right.properties.forEach((p) => {
                const key = t.isObjectProperty(p) ? getPropKey(p) : null;
                if (key) exportsList.add(key);
                if (key && appInfo.appVar && t.isIdentifier(p.value, { name: appInfo.appVar })) appInfo.exportsApp = true;
              });
            } else if (isFunctionNode(right)) {
              exportsList.add('defaultExport');
            }
          } else if (leftName.startsWith('module.exports.') || leftName.startsWith('exports.')) {
            usesCjs = true;
            const exportName = leftName.split('.').pop();
            exportsList.add(exportName);
            if (isFunctionNode(right)) recordFunction(astPath.get('right'), exportName);
          }
        },

        CallExpression(astPath) {
          const node = astPath.node;
          const callee = node.callee;

          // CommonJS require('...')
          if (t.isIdentifier(callee, { name: 'require' })) {
            const arg = node.arguments[0];
            if (t.isStringLiteral(arg)) {
              usesCjs = true;
              let specifiers = ['cjsRequire'];
              const parent = astPath.parentPath;
              if (parent.isVariableDeclarator()) {
                const id = parent.node.id;
                if (t.isIdentifier(id)) {
                  specifiers = [id.name];
                  localBindings[id.name] = arg.value;
                } else if (t.isObjectPattern(id)) {
                  specifiers = id.properties
                    .map((p) => (t.isObjectProperty(p) ? getPropKey(p) : null))
                    .filter(Boolean);
                  id.properties.forEach((p) => {
                    if (t.isObjectProperty(p) && t.isIdentifier(p.value)) localBindings[p.value.name] = arg.value;
                  });
                }
              }
              imports.push({ source: arg.value, specifiers, kind: 'cjs' });
            }
            return;
          }

          // mongoose.model('Order', OrderSchema) / model('Order', schema)
          const calleeName = memberChainName(callee);
          if ((calleeName === 'mongoose.model' || calleeName === 'model') && t.isStringLiteral(node.arguments[0])) {
            modelRegistrations.push({
              modelName: node.arguments[0].value,
              schemaVar: t.isIdentifier(node.arguments[1]) ? node.arguments[1].name : null,
            });
          }

          // mongoose.Schema({...}) without `new`
          if (calleeName === 'mongoose.Schema' && node.arguments.length > 0) {
            const varName = astPath.parentPath.isVariableDeclarator() && t.isIdentifier(astPath.parentPath.node.id)
              ? astPath.parentPath.node.id.name
              : `__schema_${anonymousSchemaCount++}`;
            schemas[varName] = parseSchemaObject(node.arguments[0]);
          }

          if (!t.isMemberExpression(callee) || !t.isIdentifier(callee.property)) return;
          const method = callee.property.name;
          const methodLower = method.toLowerCase();
          const objectName = t.isIdentifier(callee.object) ? callee.object.name : null;

          // app.listen(...)
          if (method === 'listen' && objectName && objectName === appInfo.appVar) {
            appInfo.listens = true;
          }

          // app.use('/prefix', router) | router.use(protect)
          if (method === 'use' && objectName && ROUTER_OBJECT_PATTERN.test(objectName)) {
            const [first, ...rest] = node.arguments;
            const prefixVal = first && (t.isStringLiteral(first) || t.isTemplateLiteral(first)) ? literalValue(first) : null;
            if (typeof prefixVal === 'string' && prefixVal.startsWith('/')) {
              rest.forEach((arg) => {
                let source = null;
                if (t.isIdentifier(arg) && localBindings[arg.name]) {
                  source = localBindings[arg.name];
                } else if (
                  t.isCallExpression(arg) &&
                  t.isIdentifier(arg.callee, { name: 'require' }) &&
                  t.isStringLiteral(arg.arguments[0])
                ) {
                  source = arg.arguments[0].value;
                } else if (t.isMemberExpression(arg) && t.isIdentifier(arg.object) && localBindings[arg.object.name]) {
                  source = localBindings[arg.object.name];
                } else if (t.isCallExpression(arg) && t.isIdentifier(arg.callee) && localBindings[arg.callee.name]) {
                  source = localBindings[arg.callee.name];
                }
                if (source) mounts.push({ prefix: prefixVal, source });
              });
            } else {
              node.arguments.forEach((arg) => {
                const name = middlewareName(arg);
                if (name && !name.startsWith('express.') && name !== 'cors') routerLevelMiddlewares.push(name);
              });
            }
            return;
          }

          // Express route registrations: router.post('/x', mw, handler) or router.route('/x').get(handler)
          if (!HTTP_VERBS.includes(methodLower)) return;
          const chainPath = resolveRouteChainPath(callee.object);
          const isRouterObject = objectName ? ROUTER_OBJECT_PATTERN.test(objectName) : false;
          const args = node.arguments;

          let routePath = null;
          let handlerArgs = [];
          if (chainPath !== null) {
            routePath = chainPath;
            handlerArgs = args;
          } else if (isRouterObject && args.length >= 2 && (t.isStringLiteral(args[0]) || t.isTemplateLiteral(args[0]))) {
            routePath = literalValue(args[0]);
            handlerArgs = args.slice(1);
          }
          if (typeof routePath !== 'string' || handlerArgs.length === 0) return;

          const handlerNode = handlerArgs[handlerArgs.length - 1];
          const middlewares = [
            ...routerLevelMiddlewares,
            ...handlerArgs.slice(0, -1).map(middlewareName).filter(Boolean),
          ];

          let handlerName = 'anonymousHandler';
          let handler = null;
          if (t.isIdentifier(handlerNode)) handlerName = handlerNode.name;
          else if (t.isMemberExpression(handlerNode) && t.isIdentifier(handlerNode.property)) handlerName = handlerNode.property.name;
          else if (isFunctionNode(handlerNode)) {
            handlerName = 'inlineHandler';
            const handlerPath = astPath.get(`arguments.${args.indexOf(handlerNode)}`);
            handler = analyzeHandlerFunction(handlerPath, `${methodLower.toUpperCase()} ${routePath}`);
          }

          const pathParams = (routePath.match(/:([A-Za-z0-9_]+)/g) || []).map((p) => p.slice(1));

          httpEndpoints.push({
            verb: methodLower.toUpperCase(),
            path: routePath,
            fullPath: routePath,
            handlerName,
            middlewares,
            requiresAuth: middlewares.some((m) => AUTH_MIDDLEWARE_PATTERN.test(m)),
            pathParams,
            handler,
            line: node.loc?.start?.line || null,
            extractionMethod: 'Babel AST Visitor',
          });
        },

        NewExpression(astPath) {
          const callee = astPath.node.callee;
          const calleeName = memberChainName(callee);
          const isSchema = calleeName === 'Schema' || calleeName === 'mongoose.Schema';
          if (isSchema && astPath.node.arguments.length > 0) {
            const varName = astPath.parentPath.isVariableDeclarator() && t.isIdentifier(astPath.parentPath.node.id)
              ? astPath.parentPath.node.id.name
              : `__schema_${anonymousSchemaCount++}`;
            schemas[varName] = parseSchemaObject(astPath.node.arguments[0]);
          }
        },

        MemberExpression(astPath) {
          const node = astPath.node;
          if (
            t.isMemberExpression(node.object) &&
            t.isIdentifier(node.object.object, { name: 'process' }) &&
            t.isIdentifier(node.object.property, { name: 'env' })
          ) {
            if (t.isIdentifier(node.property) && !node.computed) processEnvKeys.add(node.property.name);
            else if (t.isStringLiteral(node.property)) processEnvKeys.add(node.property.value);
          }
        },
      });
    } catch {
      // Regex-assisted fallback scanner for unparseable files
      const routeRegex = /(?:router|app)\.(get|post|put|delete|patch)\s*\(\s*['"`]([^'"`]+)['"`]/gi;
      let match;
      while ((match = routeRegex.exec(code)) !== null) {
        httpEndpoints.push({
          verb: match[1].toUpperCase(),
          path: match[2],
          fullPath: match[2],
          handlerName: 'regexFallbackHandler',
          middlewares: [],
          requiresAuth: false,
          pathParams: (match[2].match(/:([A-Za-z0-9_]+)/g) || []).map((p) => p.slice(1)),
          handler: null,
          extractionMethod: 'Regex-Assisted Fallback',
        });
      }
      const envRegex = /process\.env\.([A-Z0-9_]+)/g;
      let envMatch;
      while ((envMatch = envRegex.exec(code)) !== null) processEnvKeys.add(envMatch[1]);
    }

    // Resolve the primary Mongoose model of this file
    let mongooseModel = null;
    const registration = modelRegistrations.find((r) => r.schemaVar && schemas[r.schemaVar]) || modelRegistrations[0];
    if (registration && registration.schemaVar && schemas[registration.schemaVar]) {
      mongooseModel = { modelName: registration.modelName, fields: schemas[registration.schemaVar] };
    } else if (Object.keys(schemas).length > 0) {
      const schemaVars = Object.keys(schemas);
      const mainVar = schemaVars[schemaVars.length - 1];
      const fallbackName = path.basename(filePath).replace(/\.[^/.]+$/, '');
      mongooseModel = { modelName: registration?.modelName || fallbackName, fields: schemas[mainVar] };
    }

    if (appInfo.createsApp && layer !== 'routes') layer = 'entry';

    return {
      filePath,
      layer,
      category: isModified ? 'MODIFIED_IN_PR' : 'SKIPPED',
      moduleSystem: usesEsm ? 'esm' : usesCjs ? 'cjs' : 'esm',
      exports: [...exportsList],
      imports,
      httpEndpoints,
      mongooseFields: mongooseModel ? mongooseModel.fields : [],
      mongooseModel,
      processEnvKeys: [...processEnvKeys],
      functions,
      mounts,
      app: appInfo,
      lines,
    };
  }

  /**
   * Recursively collect all source files (.js, .mjs, .cjs, .ts, .tsx) from disk
   */
  static collectFilesFromDisk(dirPath, filesList = [], maxFiles = 400) {
    if (!fs.existsSync(dirPath)) return filesList;
    const entries = fs.readdirSync(dirPath, { withFileTypes: true });

    for (const entry of entries) {
      if (filesList.length >= maxFiles) break;
      const fullPath = path.join(dirPath, entry.name);
      if (entry.isDirectory()) {
        if (!IGNORED_DIRS.includes(entry.name) && !entry.name.startsWith('.')) {
          this.collectFilesFromDisk(fullPath, filesList, maxFiles);
        }
      } else if (entry.isFile()) {
        const ext = path.extname(entry.name).toLowerCase();
        const isTestFile = /\.(test|spec)\.[a-z]+$/i.test(entry.name);
        const isConfigFile = /(^|\.)config\.(c|m)?js$/i.test(entry.name) && !entry.name.includes('cloudinary');
        if (SOURCE_EXTS.includes(ext) && !isTestFile && !entry.name.endsWith('.d.ts') && !isConfigFile) {
          filesList.push(fullPath);
        }
      }
    }
    return filesList;
  }

  /**
   * Resolve an import specifier from one scanned file to another scanned file
   */
  static resolveImportTarget(fromFilePath, source, nodesByStrippedPath) {
    if (!source) return null;
    let candidate = null;
    if (source.startsWith('.')) {
      candidate = path.posix.normalize(path.posix.join(path.posix.dirname(fromFilePath), source));
    } else if (/^(@\/|~\/|src\/)/.test(source)) {
      candidate = source.replace(/^(@\/|~\/)/, 'src/');
    } else {
      return null; // npm package
    }
    const stripped = stripExt(candidate).replace(/^\.\//, '');
    return nodesByStrippedPath.get(stripped) || nodesByStrippedPath.get(`${stripped}/index`) || null;
  }

  /**
   * Pure in-memory AST Graph Builder: takes [{ relPath, code }] and constructs
   * nodes, directed dependency edges, router mount prefixes, handlers, and PR blast radius.
   */
  static buildCallGraphFromFiles(fileEntries = [], conventions = {}, modifiedFiles = [], packageInfo = null, meta = {}) {
    if (!Array.isArray(fileEntries) || fileEntries.length === 0) {
      throw new Error('No JavaScript/TypeScript source files available for AST analysis.');
    }

    const normalizedModifiedFiles = (modifiedFiles || [])
      .map((f) => String(f).replace(/\\/g, '/').toLowerCase())
      .filter(Boolean);

    const rawNodes = [];
    const usedIds = new Set();
    const allEnvKeys = new Set();

    for (const { relPath, code } of fileEntries) {
      const normalizedRelPath = relPath.toLowerCase();
      const isModified = normalizedModifiedFiles.some(
        (mf) => normalizedRelPath === mf || mf.endsWith(`/${normalizedRelPath}`) || normalizedRelPath.endsWith(`/${mf}`)
      );

      const parsed = this.analyzeFile(relPath, code, isModified, conventions);

      const baseName = path.posix.basename(relPath);
      const nameWithoutExt = baseName.replace(/\.[^/.]+$/, '');
      let nodeId = `${parsed.layer}-${nameWithoutExt}`;
      let suffix = 2;
      while (usedIds.has(nodeId)) nodeId = `${parsed.layer}-${nameWithoutExt}-${suffix++}`;
      usedIds.add(nodeId);

      parsed.processEnvKeys.forEach((k) => allEnvKeys.add(k));

      rawNodes.push({
        id: nodeId,
        label: baseName,
        layer: parsed.layer,
        category: parsed.category,
        filePath: relPath,
        lines: parsed.lines,
        moduleSystem: parsed.moduleSystem,
        exports: parsed.exports,
        imports: parsed.imports,
        httpEndpoints: parsed.httpEndpoints,
        mongooseFields: parsed.mongooseFields,
        mongooseSchema: parsed.mongooseModel
          ? {
              modelName: parsed.mongooseModel.modelName,
              collection: `${parsed.mongooseModel.modelName.toLowerCase()}s`,
              fields: parsed.mongooseModel.fields,
            }
          : null,
        processEnvKeys: parsed.processEnvKeys,
        functions: parsed.functions,
        mounts: parsed.mounts,
        app: parsed.app,
      });
    }

    const nodesByStrippedPath = new Map(rawNodes.map((n) => [stripExt(n.filePath), n]));

    // 1. Directed dependency edges from resolved imports
    const edges = [];
    const edgeKeys = new Set();
    const dependencies = new Map(rawNodes.map((n) => [n.id, new Set()]));
    for (const sourceNode of rawNodes) {
      for (const imp of sourceNode.imports) {
        const target = this.resolveImportTarget(sourceNode.filePath, imp.source, nodesByStrippedPath);
        if (!target || target.id === sourceNode.id) continue;
        const key = `${sourceNode.id}->${target.id}`;
        if (edgeKeys.has(key)) continue;
        edgeKeys.add(key);
        dependencies.get(sourceNode.id).add(target.id);
        edges.push({ id: `e${edges.length + 1}`, source: sourceNode.id, target: target.id, animated: false });
      }
    }

    // 2. Router mount prefixes (app.use('/api/orders', orderRoutes) + nested router.use('/sub', subRouter))
    for (let pass = 0; pass < 3; pass += 1) {
      for (const node of rawNodes) {
        const parentPrefix = node.mountPrefix || '';
        for (const mount of node.mounts || []) {
          const target = this.resolveImportTarget(node.filePath, mount.source, nodesByStrippedPath);
          if (!target) continue;
          const combined = joinUrl(parentPrefix, mount.prefix);
          if (!target.mountPrefix || (parentPrefix && !target.mountPrefix.startsWith(parentPrefix))) {
            target.mountPrefix = combined;
          }
        }
      }
    }

    // 3. Link endpoints to handlers and models
    const nodeById = new Map(rawNodes.map((n) => [n.id, n]));
    const modelNodes = rawNodes.filter((n) => n.mongooseSchema);
    for (const node of rawNodes) {
      if (!node.httpEndpoints.length) continue;
      const directDeps = [...dependencies.get(node.id)].map((id) => nodeById.get(id));
      const relatedModels = new Set(directDeps.filter((d) => d?.mongooseSchema).map((d) => d.mongooseSchema.modelName));

      node.httpEndpoints = node.httpEndpoints.map((ep) => {
        const endpoint = { ...ep, fullPath: joinUrl(node.mountPrefix || '', ep.path) };
        if (!endpoint.handler && endpoint.handlerName && !['anonymousHandler', 'regexFallbackHandler'].includes(endpoint.handlerName)) {
          const owner =
            directDeps.find((d) => d?.functions?.[endpoint.handlerName]) ||
            (node.functions?.[endpoint.handlerName] ? node : null) ||
            rawNodes.find((n) => n.functions?.[endpoint.handlerName]);
          if (owner) {
            endpoint.handler = owner.functions[endpoint.handlerName];
            endpoint.handlerFile = owner.filePath;
            [...dependencies.get(owner.id)]
              .map((id) => nodeById.get(id))
              .filter((d) => d?.mongooseSchema)
              .forEach((d) => relatedModels.add(d.mongooseSchema.modelName));
          }
        }
        return endpoint;
      });
      node.relatedModels = [...relatedModels];
      if (node.relatedModels.length === 0 && modelNodes.length === 1) {
        node.relatedModels = [modelNodes[0].mongooseSchema.modelName];
      }
    }

    // 4. Blast radius: transitive dependents of modified files
    const dependents = new Map(rawNodes.map((n) => [n.id, new Set()]));
    for (const [from, targets] of dependencies.entries()) {
      targets.forEach((to) => dependents.get(to).add(from));
    }
    const modifiedIds = new Set(rawNodes.filter((n) => n.category === 'MODIFIED_IN_PR').map((n) => n.id));
    const blastIds = new Set();
    const queue = [...modifiedIds];
    while (queue.length) {
      const current = queue.shift();
      for (const dependent of dependents.get(current) || []) {
        if (!modifiedIds.has(dependent) && !blastIds.has(dependent)) {
          blastIds.add(dependent);
          queue.push(dependent);
        }
      }
    }

    const finalNodes = rawNodes.map((n) => {
      const { mounts, ...rest } = n;
      let category = 'SKIPPED';
      if (modifiedIds.has(n.id)) category = 'MODIFIED_IN_PR';
      else if (blastIds.has(n.id)) category = 'IN_BLAST_RADIUS';
      return { ...rest, category };
    });

    const finalEdges = edges.map((e) => {
      const hot = modifiedIds.has(e.target) || blastIds.has(e.source) || modifiedIds.has(e.source);
      return {
        ...e,
        animated: hot,
        style: { stroke: hot ? '#F59E0B' : '#52525B', strokeWidth: hot ? 1.6 : 1.2 },
      };
    });

    const totalEndpoints = finalNodes.reduce((sum, n) => sum + n.httpEndpoints.length, 0);
    const impactedEndpoints = modifiedIds.size
      ? finalNodes
          .filter((n) => n.category !== 'SKIPPED')
          .reduce((sum, n) => sum + n.httpEndpoints.length, 0)
      : totalEndpoints;
    const appEntryNode = finalNodes.find((n) => n.app?.createsApp);

    const esmFiles = finalNodes.filter((n) => n.moduleSystem === 'esm').length;
    const detectedModuleSystem = packageInfo
      ? packageInfo.type === 'module'
        ? 'esm'
        : 'cjs'
      : esmFiles >= finalNodes.length / 2
      ? 'esm'
      : 'cjs';

    const summary = {
      totalFilesTraversed: finalNodes.length,
      totalEndpoints,
      routesImpacted: impactedEndpoints,
      modelsDiscovered: modelNodes.length,
      envKeysSynthesized: [...allEnvKeys],
      moduleSystem: detectedModuleSystem,
      packageInfo,
      scanSource: meta.scanSource || 'disk',
      appEntry: appEntryNode
        ? { filePath: appEntryNode.filePath, exportsApp: appEntryNode.app.exportsApp, listens: appEntryNode.app.listens }
        : null,
      modifiedFiles: finalNodes.filter((n) => n.category === 'MODIFIED_IN_PR').map((n) => n.filePath),
      blastRadiusFiles: finalNodes.filter((n) => n.category === 'IN_BLAST_RADIUS').map((n) => n.filePath),
    };

    logger.stage(
      2,
      meta.scanSource === 'github-api' ? 'AST Remote GitHub Scanner' : 'AST Live Disk Scanner',
      `Parsed ${finalNodes.length} files (${totalEndpoints} routes, ${finalEdges.length} dependency edges).`
    );

    return {
      scannedOnDisk: meta.scanSource !== 'github-api',
      scannedFromGitHub: meta.scanSource === 'github-api',
      rootPath: meta.rootPath || '',
      layers: GRAPH_LAYERS,
      nodes: finalNodes,
      edges: finalEdges,
      summary,
    };
  }

  /**
   * Live Disk Scanner: read files from local folder and build the AST call graph.
   */
  static scanRepositoryOnDisk(repoRootPath, conventions = {}, modifiedFiles = []) {
    if (!fs.existsSync(repoRootPath)) {
      throw new Error(`Repository root path does not exist on disk: ${repoRootPath}`);
    }

    const collectedFilePaths = this.collectFilesFromDisk(repoRootPath);
    if (collectedFilePaths.length === 0) {
      throw new Error(`No JavaScript/TypeScript source files found in: ${repoRootPath}`);
    }

    const fileEntries = collectedFilePaths.map((absPath) => ({
      relPath: path.relative(repoRootPath, absPath).replace(/\\/g, '/'),
      code: fs.readFileSync(absPath, 'utf-8'),
    }));

    let packageInfo = null;
    const packageJsonPath = path.join(repoRootPath, 'package.json');
    if (fs.existsSync(packageJsonPath)) {
      try {
        const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
        const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
        packageInfo = {
          name: pkg.name || null,
          type: pkg.type || 'commonjs',
          hasJest: Boolean(allDeps.jest),
          hasSupertest: Boolean(allDeps.supertest),
          testScript: pkg.scripts?.test || null,
        };
      } catch {
        packageInfo = null;
      }
    }

    return this.buildCallGraphFromFiles(fileEntries, conventions, modifiedFiles, packageInfo, {
      scanSource: 'disk',
      rootPath: repoRootPath,
    });
  }

  /**
   * Remote GitHub API Scanner (In-Memory — Zero Local Clone Required):
   * Fetches repository tree via GitHub REST API and raw source files into memory,
   * then parses every backend JS/TS file through Babel AST.
   */
  static async scanRepositoryFromGitHub(owner, repo, branch = 'main', conventions = {}, modifiedFiles = []) {
    const githubToken = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
    const apiHeaders = {
      Accept: 'application/vnd.github.v3+json',
      'User-Agent': 'Test360-AI-AST-Engine',
      ...(githubToken ? { Authorization: `Bearer ${githubToken}` } : {}),
    };

    // 1. Resolve branch & fetch recursive git tree
    let targetBranch = branch || 'main';
    let treeData = null;

    const tryBranches = [...new Set([targetBranch, 'main', 'master'])];
    for (const candidateBranch of tryBranches) {
      const res = await fetch(
        `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/git/trees/${encodeURIComponent(candidateBranch)}?recursive=1`,
        { headers: apiHeaders }
      );
      if (res.ok) {
        treeData = await res.json();
        targetBranch = candidateBranch;
        break;
      }
    }

    if (!treeData || !Array.isArray(treeData.tree)) {
      throw new Error(`Could not fetch file tree from GitHub for ${owner}/${repo}.`);
    }

    // 2. Filter tree entries to backend JS/TS source files
    const blobs = treeData.tree.filter((item) => item.type === 'blob' && item.path);

    const isIgnoredPath = (filePath) => {
      const segments = filePath.split('/');
      const fileName = segments[segments.length - 1];
      if (
        segments
          .slice(0, -1)
          .some(
            (seg) =>
              IGNORED_DIRS.includes(seg.toLowerCase()) ||
              seg.toLowerCase().startsWith('frontend') ||
              seg.toLowerCase().startsWith('client') ||
              seg.startsWith('.')
          )
      ) {
        return true;
      }
      if (/\.(test|spec)\.[a-z]+$/i.test(fileName) || fileName.endsWith('.d.ts')) return true;
      if (/(^|\.)config\.(c|m)?js$/i.test(fileName) && !fileName.includes('cloudinary')) return true;
      const ext = path.posix.extname(fileName).toLowerCase();
      return !SOURCE_EXTS.includes(ext);
    };

    const sourceBlobs = blobs.filter((b) => !isIgnoredPath(b.path)).slice(0, 120);
    if (sourceBlobs.length === 0) {
      throw new Error(`No backend JavaScript/TypeScript source files found in GitHub repo ${owner}/${repo}.`);
    }

    // 3. Helper to fetch raw file text directly into memory (no local disk write)
    const fetchRawFile = async (filePath) => {
      const encodedPath = filePath.split('/').map(encodeURIComponent).join('/');
      const rawUrl = `https://raw.githubusercontent.com/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/${encodeURIComponent(targetBranch)}/${encodedPath}`;
      const res = await fetch(rawUrl, {
        headers: githubToken ? { Authorization: `Bearer ${githubToken}`, 'User-Agent': 'Test360-AI-AST-Engine' } : { 'User-Agent': 'Test360-AI-AST-Engine' },
      });
      if (!res.ok) return null;
      return await res.text();
    };

    // 4. Optional package.json detection (root, backend/, or server/)
    let packageInfo = null;
    const pkgCandidates = ['backend/package.json', 'server/package.json', 'package.json'].filter((p) =>
      blobs.some((b) => b.path === p)
    );
    if (pkgCandidates.length > 0) {
      try {
        const pkgRaw = await fetchRawFile(pkgCandidates[0]);
        if (pkgRaw) {
          const pkg = JSON.parse(pkgRaw);
          const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
          packageInfo = {
            name: pkg.name || null,
            type: pkg.type || 'commonjs',
            hasJest: Boolean(allDeps.jest),
            hasSupertest: Boolean(allDeps.supertest),
            testScript: pkg.scripts?.test || null,
          };
        }
      } catch {
        packageInfo = null;
      }
    }

    // 5. Fetch source files concurrently in batches of 12
    const fileEntries = [];
    const batchSize = 12;
    for (let i = 0; i < sourceBlobs.length; i += batchSize) {
      const batch = sourceBlobs.slice(i, i + batchSize);
      const results = await Promise.all(
        batch.map(async (item) => {
          const code = await fetchRawFile(item.path);
          return code !== null ? { relPath: item.path, code } : null;
        })
      );
      results.filter(Boolean).forEach((entry) => fileEntries.push(entry));
    }

    return this.buildCallGraphFromFiles(fileEntries, conventions, modifiedFiles, packageInfo, {
      scanSource: 'github-api',
      rootPath: `github://${owner}/${repo}@${targetBranch}`,
    });
  }
}
