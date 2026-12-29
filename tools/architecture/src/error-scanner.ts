import ts from 'typescript';

const plainErrors = new Set(['Error', 'TypeError', 'RangeError', 'SyntaxError', 'AggregateError']);
const reporters = new Set(['fail', 'report', '#report', 'write', '#log', 'log']);
const reason = /\bExpected: \S/u;

/**
 * Reads how a file treats its errors (038/FR-001, FR-009). `plain` are the errors without a kind.
 * `silent` are the places that catch an error and go on, without a report and without a reason. A
 * place that ends with `throw` does not go on. A reason is a comment that begins with `Expected:`.
 */
export default class ErrorScanner {
  constructor(private readonly target: ts.ScriptTarget = ts.ScriptTarget.ES2022) {}

  scan(fileName: string, text: string): { plain: number[]; silent: number[] } {
    const source = ts.createSourceFile(fileName, text, this.target, true, ts.ScriptKind.TS);
    const plain: number[] = [];
    const silent: number[] = [];
    const line = (node: ts.Node) => source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
    const visit = (node: ts.Node): void => {
      if (ErrorScanner.isPlain(node)) {
        plain.push(line(node));
      }
      if (ts.isCatchClause(node) && !ErrorScanner.answers(node.block)) {
        silent.push(line(node));
      }
      if (ErrorScanner.isCatchCall(node) && !ErrorScanner.handles(node)) {
        silent.push(line(node.expression));
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
    return { plain, silent };
  }

  private static isPlain(node: ts.Node): boolean {
    if (ts.isNewExpression(node) || ts.isCallExpression(node)) {
      return ts.isIdentifier(node.expression) && plainErrors.has(node.expression.text);
    }
    return ts.isHeritageClause(node) && node.types
      .some(({ expression }) => ts.isIdentifier(expression) && plainErrors.has(expression.text));
  }

  private static isCatchCall(node: ts.Node): node is ts.CallExpression {
    return ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)
      && node.expression.name.text === 'catch';
  }

  /** The reason of `.catch()` is before its statement, because the call is often one line. */
  private static handles(node: ts.CallExpression): boolean {
    const [callback] = node.arguments;
    if (callback && (ts.isArrowFunction(callback) || ts.isFunctionExpression(callback))
      && ts.isBlock(callback.body) && ErrorScanner.answers(callback.body)) {
      return true;
    }
    let statement: ts.Node = node;
    while (!ts.isStatement(statement)) {
      statement = statement.parent;
    }
    return reason.test(statement.getFullText().slice(0, statement.getLeadingTriviaWidth()));
  }

  private static answers(block: ts.Block): boolean {
    const last = block.statements.at(-1);
    return (last !== undefined && ts.isThrowStatement(last))
      || reason.test(block.getText().split('\n').filter((text) => text.trim().startsWith('//')).join(' '))
      || block.statements.some(ErrorScanner.reports);
  }

  /** Only a report that always happens counts, not one inside a condition. */
  private static reports(this: void, statement: ts.Statement): boolean {
    const inner = ts.isExpressionStatement(statement) ? statement.expression
      : ts.isReturnStatement(statement) && statement.expression;
    if (!inner || !ts.isCallExpression(inner)) {
      return false;
    }
    const { expression } = inner;
    return (ts.isIdentifier(expression) && reporters.has(expression.text))
      || (ts.isPropertyAccessExpression(expression) && (reporters.has(expression.name.text)
        || expression.name.text === '#refused'));
  }
}
