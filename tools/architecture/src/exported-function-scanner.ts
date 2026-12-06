import ts from 'typescript';

/**
 * Finds module-level exported functions: `export function f()` and
 * `export const f = () => {}`. Decision 0005 keeps business rules in classes, so
 * these are not allowed in domain, application, and adapters (XNU-37).
 */
export default class ExportedFunctionScanner {
  constructor(private readonly target: ts.ScriptTarget = ts.ScriptTarget.ES2022) {}

  scan(fileName: string, text: string): string[] {
    const source = ts.createSourceFile(fileName, text, this.target, false, ts.ScriptKind.TS);
    const names: string[] = [];
    const localFunctions = ExportedFunctionScanner.localFunctions(source);
    source.statements.forEach((statement) => {
      if (ts.isExportDeclaration(statement) && !statement.moduleSpecifier
        && statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        statement.exportClause.elements.forEach((element) => {
          const local = (element.propertyName ?? element.name).text;
          if (localFunctions.has(local)) {
            names.push(element.name.text);
          }
        });
        return;
      }
      if (!ExportedFunctionScanner.isExported(statement)) {
        return;
      }
      if (ts.isFunctionDeclaration(statement)) {
        names.push(statement.name?.text ?? 'default');
      }
      if (ts.isVariableStatement(statement)) {
        statement.declarationList.declarations.forEach((declaration) => {
          const init = declaration.initializer;
          if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
            && ts.isIdentifier(declaration.name)) {
            names.push(declaration.name.text);
          }
        });
      }
    });
    return names;
  }

  private static localFunctions(source: ts.SourceFile): Set<string> {
    const names = new Set<string>();
    source.statements.forEach((statement) => {
      if (ts.isFunctionDeclaration(statement) && statement.name) {
        names.add(statement.name.text);
      }
      if (ts.isVariableStatement(statement)) {
        statement.declarationList.declarations.forEach((declaration) => {
          const init = declaration.initializer;
          if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))
            && ts.isIdentifier(declaration.name)) {
            names.add(declaration.name.text);
          }
        });
      }
    });
    return names;
  }

  private static isExported(statement: ts.Statement): boolean {
    return ts.canHaveModifiers(statement)
      && (ts.getModifiers(statement) ?? []).some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  }
}
