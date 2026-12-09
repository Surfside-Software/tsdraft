import { defineRule } from "@oxlint/plugins";

import type { ESTree, Scope, SourceCode } from "@oxlint/plugins";

/** How many variables and local calls the rule follows from a comparison to a clock. */
const DEPTH = 4;

/** Assertion helpers that hold their first argument under their second. */
const UNDER = new Set(["isBelow", "isAtMost", "toBeLessThan", "toBeLessThanOrEqual"]);

type Fn = ESTree.ArrowFunctionExpression | ESTree.Function;

function unwrapped(node: ESTree.Node): ESTree.Node {
  let inner = node;

  while (
    inner.type === "ParenthesizedExpression" ||
    inner.type === "TSAsExpression" ||
    inner.type === "TSSatisfiesExpression" ||
    inner.type === "TSNonNullExpression" ||
    inner.type === "ChainExpression"
  )
    inner = inner.expression;

  return inner;
}

function memberName(node: ESTree.MemberExpression): string | undefined {
  return node.property.type === "Identifier" && !node.computed ? node.property.name : undefined;
}

function isNamed(node: ESTree.Node, name: string): boolean {
  const inner = unwrapped(node);

  return inner.type === "Identifier" && inner.name === name;
}

/** `cpuMs()`, `performance.now()`, `Date.now()`, `process.hrtime()` or `process.hrtime.bigint()`. */
function isClockCall(node: ESTree.Node): boolean {
  const call = unwrapped(node);

  if (call.type !== "CallExpression") return false;
  const callee = unwrapped(call.callee);

  if (isNamed(callee, "cpuMs")) return true;

  if (callee.type !== "MemberExpression") return false;
  const method = memberName(callee);

  if (method === "now")
    return isNamed(callee.object, "performance") || isNamed(callee.object, "Date");

  if (method === "hrtime") return isNamed(callee.object, "process") && call.arguments.length === 0;

  const hrtime = unwrapped(callee.object);

  return (
    method === "bigint" &&
    hrtime.type === "MemberExpression" &&
    memberName(hrtime) === "hrtime" &&
    isNamed(hrtime.object, "process")
  );
}

/** What a local name was declared with, and the property it took if it was destructured. */
function declared(sourceCode: SourceCode, node: ESTree.Node) {
  const identifier = unwrapped(node);

  if (identifier.type !== "Identifier") return undefined;
  let scope: Scope = sourceCode.getScope(identifier);
  let definition = scope.set.get(identifier.name)?.defs[0];

  while (definition === undefined && scope.upper !== null) {
    scope = scope.upper;
    definition = scope.set.get(identifier.name)?.defs[0];
  }

  if (definition?.type === "FunctionName") return { value: definition.node, key: undefined };

  if (definition?.type !== "Variable" || definition.node.type !== "VariableDeclarator")
    return undefined;
  const { id, init } = definition.node;

  if (init === null) return undefined;

  if (id.type === "Identifier") return { value: init, key: undefined };

  if (id.type !== "ObjectPattern") return undefined;

  for (const each of id.properties)
    if (each.type === "Property" && isNamed(each.value, identifier.name))
      return !each.computed && each.key.type === "Identifier"
        ? { value: init, key: each.key.name }
        : undefined;

  return undefined;
}

/** What a function returns: its expression body, or each `return` of its own body. */
function returned(fn: Fn): ESTree.Node[] {
  if (fn.body === null || fn.body === undefined) return [];

  if (fn.body.type !== "BlockStatement") return [fn.body];
  const found: ESTree.Node[] = [];

  const walk = (node: ESTree.Statement | null | undefined): void => {
    if (node === null || node === undefined) return;

    switch (node.type) {
      case "ReturnStatement":
        if (node.argument !== null) found.push(node.argument);

        return;
      case "BlockStatement":
        return node.body.forEach(walk);
      case "IfStatement":
        walk(node.consequent);

        return walk(node.alternate);
      case "TryStatement":
        walk(node.block);
        walk(node.handler?.body);

        return walk(node.finalizer);
      case "SwitchStatement":
        return node.cases.forEach((each) => each.consequent.forEach(walk));
      case "DoWhileStatement":
      case "ForInStatement":
      case "ForOfStatement":
      case "ForStatement":
      case "LabeledStatement":
      case "WhileStatement":
        return walk(node.body);
      default:
    }
  };

  fn.body.body.forEach(walk);

  return found;
}

function propertyOf(node: ESTree.Node, key: string): ESTree.Node | undefined {
  const object = unwrapped(node);

  if (object.type !== "ObjectExpression") return undefined;

  for (const each of object.properties)
    if (
      each.type === "Property" &&
      !each.computed &&
      each.key.type === "Identifier" &&
      each.key.name === key
    )
      return each.value;

  return undefined;
}

/** What a call of a local function gives, or the given key of each object it gives. */
function calledValues(sourceCode: SourceCode, call: ESTree.Node, key: string | undefined) {
  const expression = unwrapped(call);

  if (expression.type !== "CallExpression") return [];
  const callee = declared(sourceCode, expression.callee);

  if (callee === undefined || callee.key !== undefined) return [];
  const fn = unwrapped(callee.value);

  if (
    fn.type !== "ArrowFunctionExpression" &&
    fn.type !== "FunctionExpression" &&
    fn.type !== "FunctionDeclaration"
  )
    return [];
  const values = returned(fn);

  return key === undefined ? values : values.flatMap((value) => propertyOf(value, key) ?? []);
}

function isReading(sourceCode: SourceCode, node: ESTree.Node): boolean {
  if (isClockCall(node)) return true;
  const local = declared(sourceCode, node);

  return local !== undefined && local.key === undefined && isClockCall(local.value);
}

/** A difference of clock readings, directly or through local variables and calls. */
function isElapsed(sourceCode: SourceCode, node: ESTree.Node, depth: number): boolean {
  if (depth > DEPTH) return false;
  const expression = unwrapped(node);
  const deeper = (each: ESTree.Node) => isElapsed(sourceCode, each, depth + 1);

  if (expression.type === "BinaryExpression") {
    if (expression.operator === "-")
      return (
        isReading(sourceCode, expression.left) && unwrapped(expression.right).type !== "Literal"
      );

    return (expression.operator === "/" || expression.operator === "*") && deeper(expression.left);
  }

  if (expression.type === "CallExpression") {
    const callee = unwrapped(expression.callee);

    if (callee.type === "MemberExpression" && isNamed(callee.object, "Math"))
      return expression.arguments.some(deeper);

    return calledValues(sourceCode, expression, undefined).some(deeper);
  }

  const local = declared(sourceCode, expression);

  if (local === undefined) return false;

  if (local.key === undefined) return deeper(local.value);

  return calledValues(sourceCode, local.value, local.key).some(deeper);
}

/** `timeLimit(...)`, or a local constant set to one. */
function isScaled(sourceCode: SourceCode, node: ESTree.Node): boolean {
  const limit = unwrapped(node);

  if (limit.type === "CallExpression") {
    const callee = unwrapped(limit.callee);

    return callee.type === "MemberExpression"
      ? memberName(callee) === "timeLimit"
      : isNamed(callee, "timeLimit");
  }

  const local = declared(sourceCode, limit);

  return local !== undefined && local.key === undefined && isScaled(sourceCode, local.value);
}

/** The condition of a loop that polls until a deadline, which the rule leaves alone. */
function isLoopTest(node: ESTree.Node): boolean {
  let child = node;
  let parent = node.parent;

  while (parent?.type === "LogicalExpression" || parent?.type === "UnaryExpression") {
    child = parent;
    parent = parent.parent;
  }

  return (
    (parent?.type === "WhileStatement" ||
      parent?.type === "DoWhileStatement" ||
      parent?.type === "ForStatement") &&
    parent.test === child
  );
}

/** Report an upper bound on elapsed time whose limit does not scale with `timeLimit`. */
export const timeLimitRule = defineRule({
  meta: {
    type: "problem",
    docs: {
      description: "Require `timeLimit(ms)` as the limit of an upper bound on elapsed time.",
    },
    messages: {
      unscaled:
        "Write this limit as `timeLimit(ms)` from the core's `test/time-limit.ts`, so it scales with `TSDRAFT_TIME_LIMIT_SCALE` on a loaded machine.",
    },
  },
  createOnce(context) {
    const check = (
      elapsed: ESTree.Node | undefined,
      limit: ESTree.Node | undefined,
      at: ESTree.Node,
    ) => {
      const { sourceCode } = context;

      if (elapsed === undefined || limit === undefined) return;

      if (!isElapsed(sourceCode, elapsed, 0)) return;

      if (isScaled(sourceCode, limit) || isElapsed(sourceCode, limit, 0)) return;
      context.report({ node: at, messageId: "unscaled" });
    };

    return {
      BinaryExpression(node) {
        if (isLoopTest(node)) return;

        if (node.operator === "<" || node.operator === "<=") check(node.left, node.right, node);

        if (node.operator === ">" || node.operator === ">=") check(node.right, node.left, node);
      },
      CallExpression(node) {
        const callee = unwrapped(node.callee);
        const name = callee.type === "MemberExpression" ? memberName(callee) : undefined;

        if (callee.type !== "MemberExpression" || name === undefined || !UNDER.has(name)) return;

        if (!name.startsWith("to")) return check(node.arguments[0], node.arguments[1], node);
        const subject = unwrapped(callee.object);

        if (subject.type === "CallExpression") check(subject.arguments[0], node.arguments[0], node);
      },
    };
  },
});
