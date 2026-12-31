import {
  existsSync, readFileSync, readdirSync, statSync,
} from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

export type Manifest = { executable: string[]; typeOnly: string[]; newest: number };

/** Production source scope of the 99% line gate (010/AC-004.1, 024/FR-006, 024/FR-007). */
export class SourceInventory {
  constructor(private readonly root: string) {}

  collect(): Manifest {
    const roots = [
      'packages', 'apps/api/src', 'apps/client/src', 'apps/backoffice/src', 'apps/model/src',
      'apps/web/src', 'apps/site/src', 'apps/backoffice-web/src', 'tools',
    ];
    const paths = roots.flatMap((part) => this.walk(path.join(this.root, part)))
      .map((file) => path.relative(this.root, file).split(path.sep).join('/'))
      .filter((file) => SourceInventory.inScope(file)).sort();
    if (paths.length === 0) throw new Error('No production source files found in the coverage scope.');
    const manifest: Manifest = { executable: [], typeOnly: [], newest: 0 };
    paths.forEach((relative) => {
      const absolute = path.join(this.root, relative);
      manifest.newest = Math.max(manifest.newest, statSync(absolute).mtimeMs);
      const parsed = ts.createSourceFile(relative, readFileSync(absolute, 'utf8'), ts.ScriptTarget.Latest, true);
      (parsed.statements.some((statement) => SourceInventory.executes(statement))
        ? manifest.executable : manifest.typeOnly).push(relative);
    });
    return manifest;
  }

  private walk(directory: string): string[] {
    if (!existsSync(directory)) return [];
    return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) return this.walk(file);
      const source = entry.name.endsWith('.ts') || entry.name.endsWith('.tsx');
      return entry.isFile() && source ? [file] : [];
    });
  }

  private static inScope(file: string): boolean {
    if (file.endsWith('.test.ts') || file.endsWith('.test.tsx')) return false;
    if (['packages/adapters/src/dry-run-database.ts', 'tools/name-guard/src/cli.ts',
      'apps/api/src/serve.ts'].includes(file)) return false;
    // 026/FR-014: only the tests of the seeds prove these, and they are outside the verification.
    if (file.startsWith('tools/seed/') || file === 'tools/lake/src/export.ts') return false;
    return /^packages\/[^/]+\/src\/.+\.ts$/u.test(file)
      || /^apps\/(api|client|backoffice|model)\/src\/.+\.ts$/u.test(file)
      || /^apps\/(web|site|backoffice-web)\/src\/.+\.tsx?$/u.test(file)
      || /^tools\/[^/]+\/src\/.+\.ts$/u.test(file);
  }

  private static executes(statement: ts.Statement): boolean {
    if (ts.isInterfaceDeclaration(statement) || ts.isTypeAliasDeclaration(statement)
      || ts.isEmptyStatement(statement)) return false;
    const modifiers = ts.canHaveModifiers(statement) ? ts.getModifiers(statement) : undefined;
    if (modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.DeclareKeyword)) {
      return false;
    }
    if (ts.isImportDeclaration(statement)) {
      const clause = statement.importClause;
      if (!clause) return true;
      if (clause.isTypeOnly) return false;
      if (clause.name) return true;
      const bindings = clause.namedBindings;
      return !bindings || ts.isNamespaceImport(bindings)
        || bindings.elements.some((element) => !element.isTypeOnly);
    }
    if (ts.isExportDeclaration(statement)) {
      if (statement.isTypeOnly) return false;
      if (statement.exportClause && ts.isNamedExports(statement.exportClause)) {
        return statement.exportClause.elements.some((element) => !element.isTypeOnly);
      }
    }
    return true;
  }
}
