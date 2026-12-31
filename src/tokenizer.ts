import { type CustomOperator } from './ast.js';

export type TokenType =
  | 'literal'
  | 'lparen'
  | 'rparen'
  | 'not'
  | 'and'
  | 'or'
  | 'custom';

export interface Token {
  readonly type: TokenType;
  /** Raw text: the operator character/word, or the literal run. */
  readonly value: string;
  /** Character offset of the token in the input expression. */
  readonly offset: number;
}

const getBuiltinTokenType = (
  text: string,
): Exclude<TokenType, 'literal' | 'custom'> | undefined => {
  switch (text) {
    case '(':
      return 'lparen';
    case ')':
      return 'rparen';
    case '!':
      return 'not';
    case '&':
      return 'and';
    case '|':
      return 'or';
    default:
      return undefined;
  }
};

const WHITESPACE_PATTERN = /^\s+$/;

const escapeRegex = (s: string): string =>
  s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const escapeCharClass = (s: string): string =>
  s.replace(/[-\\^\]]/g, '\\$&');

export const compileTokenizer = (
  customOperators?: readonly CustomOperator[],
): ((expression: string) => Token[]) => {
  if (!customOperators || customOperators.length === 0) {
    const builtinPattern = /\s+|[!&|()]|[^!&|()\s]+/gu;
    return (expression: string): Token[] => {
      const tokens: Token[] = [];
      for (const match of expression.matchAll(builtinPattern)) {
        const text = match[0];
        if (WHITESPACE_PATTERN.test(text)) {
          continue;
        }
        const builtinType = getBuiltinTokenType(text);
        tokens.push({
          type: builtinType ?? 'literal',
          value: text,
          offset: match.index!,
        });
      }
      return tokens;
    };
  }

  const customSymbolSet = new Set<string>();
  const wordOps: string[] = [];
  const multiCharSymbols: string[] = [];
  let delimiters = '()!&|';

  // Sort by length descending so longer operators match before prefixes (e.g. '->' before '-')
  const sortedOperators = [...customOperators].sort(
    (a, b) => b.symbol.length - a.symbol.length,
  );

  for (const op of sortedOperators) {
    customSymbolSet.add(op.symbol);
    if (/^\w+$/.test(op.symbol)) {
      wordOps.push(`\\b${op.symbol}\\b`);
    } else if (op.symbol.length === 1) {
      delimiters += op.symbol;
    } else {
      multiCharSymbols.push(escapeRegex(op.symbol));
    }
  }

  const delimiterClass = escapeCharClass(delimiters);
  const literalChar = `[^\\s${delimiterClass}]`;
  // Only a complete symbol ends a literal: '-' in 'foo-bar' is not '->'.
  const literalPattern = multiCharSymbols.length
    ? `(?:(?!${multiCharSymbols.join('|')})${literalChar})+`
    : `${literalChar}+`;
  const dynamicPattern = new RegExp(
    [
      '\\s+',
      ...wordOps,
      ...multiCharSymbols,
      `[${delimiterClass}]`,
      literalPattern,
    ].join('|'),
    'gu',
  );

  return (expression: string): Token[] => {
    const tokens: Token[] = [];
    for (const match of expression.matchAll(dynamicPattern)) {
      const text = match[0];
      if (WHITESPACE_PATTERN.test(text)) {
        continue;
      }
      let type: TokenType;
      const builtinType = getBuiltinTokenType(text);
      if (builtinType) {
        type = builtinType;
      } else if (customSymbolSet.has(text)) {
        type = 'custom';
      } else {
        type = 'literal';
      }
      tokens.push({
        type,
        value: text,
        offset: match.index!,
      });
    }
    return tokens;
  };
};

export const tokenize = compileTokenizer();
