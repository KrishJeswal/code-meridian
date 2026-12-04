import { ts } from "ts-morph";

export interface Exports {
  names: string[];
  // Why names may be missing, or null when the list is complete.
  incomplete: string | null;
}

const MAX_REASON = 80;

function hasModifier(node: ts.Node, kind: ts.SyntaxKind): boolean {
  return ts.canHaveModifiers(node) && (ts.getModifiers(node) ?? []).some((m) => m.kind === kind);
}

function bindingNames(name: ts.BindingName, out: string[]): void {
  if (ts.isIdentifier(name)) out.push(name.text);
  else for (const el of name.elements) if (!ts.isOmittedExpression(el)) bindingNames(el.name, out);
}

function staticName(node: ts.Node): string | null {
  // ['b'] is a computed key whose value is still spelled out.
  if (ts.isComputedPropertyName(node)) return staticName(node.expression);
  if (ts.isIdentifier(node) || ts.isPrivateIdentifier(node)) return node.text;
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isNumericLiteral(node)) return node.text;
  return null;
}

// `module.exports`, or `exports` itself.
function isExportsObject(node: ts.Expression): boolean {
  if (ts.isIdentifier(node)) return node.text === "exports";
  return (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === "module" &&
    node.name.text === "exports"
  );
}

function isModuleExports(node: ts.Expression): boolean {
  return ts.isPropertyAccessExpression(node) && isExportsObject(node) && !ts.isIdentifier(node);
}

// Names a module exports, read from syntax only. ES module declarations and
// specifiers; CommonJS assignments to module.exports / exports and
// Object.defineProperty(exports, "x"). Anything whose names aren't spelled
// out (export *, a spread, a computed key) marks the list incomplete instead
// of being guessed at.
export function extractExports(sf: ts.SourceFile): Exports {
  const names: string[] = [];
  const gaps: string[] = [];
  const text = (n: ts.Node) => {
    const t = n.getText(sf).replace(/\s+/g, " ");
    return t.length > MAX_REASON ? `${t.slice(0, MAX_REASON)}…` : t;
  };

  for (const st of sf.statements) {
    if (ts.isExportAssignment(st)) {
      names.push("default");
    } else if (ts.isExportDeclaration(st)) {
      const clause = st.exportClause;
      if (!clause) gaps.push(text(st));
      else if (ts.isNamespaceExport(clause)) names.push(clause.name.text);
      else for (const el of clause.elements) names.push(el.name.text);
    } else if (hasModifier(st, ts.SyntaxKind.ExportKeyword)) {
      if (hasModifier(st, ts.SyntaxKind.DefaultKeyword)) names.push("default");
      else if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) bindingNames(d.name, names);
      else if (
        (ts.isFunctionDeclaration(st) ||
          ts.isClassDeclaration(st) ||
          ts.isInterfaceDeclaration(st) ||
          ts.isTypeAliasDeclaration(st) ||
          ts.isEnumDeclaration(st) ||
          ts.isModuleDeclaration(st)) &&
        st.name
      ) {
        const n = staticName(st.name);
        if (n) names.push(n);
      }
    }
  }

  const visit = (node: ts.Node): void => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      const left = node.left;
      if (isModuleExports(left)) {
        // module.exports = { a, b } names a and b; anything else is the
        // module itself.
        const right = node.right;
        if (ts.isObjectLiteralExpression(right)) {
          for (const p of right.properties) {
            const n = p.name ? staticName(p.name) : null;
            if (n !== null && !ts.isSpreadAssignment(p)) names.push(n);
            else gaps.push(text(p));
          }
        } else names.push("default");
      } else if (ts.isPropertyAccessExpression(left) && isExportsObject(left.expression)) {
        names.push(left.name.text);
      } else if (ts.isElementAccessExpression(left) && isExportsObject(left.expression)) {
        const n = staticName(left.argumentExpression);
        if (n !== null) names.push(n);
        else gaps.push(text(left));
      }
    } else if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === "Object" &&
      node.arguments.length >= 1 &&
      isExportsObject(node.arguments[0])
    ) {
      const fn = node.expression.name.text;
      const key = node.arguments[1];
      if (fn === "defineProperty" && key) {
        const n = staticName(key);
        if (n !== null) names.push(n);
        else gaps.push(text(node));
      } else if (fn === "assign") gaps.push(text(node));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return {
    // __esModule is the marker compilers add, not something the module offers.
    names: [...new Set(names)].filter((n) => n !== "__esModule").sort(),
    incomplete: gaps.length === 0 ? null : gaps.slice(0, 3).join("; ") + (gaps.length > 3 ? ` (+${gaps.length - 3} more)` : ""),
  };
}
