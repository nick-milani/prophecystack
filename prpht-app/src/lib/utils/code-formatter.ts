/**
 * Code formatting utility using Prettier
 * Supports JavaScript, TypeScript, Python, and JSON
 */

import * as prettier from 'prettier/standalone';
import * as prettierPluginBabel from 'prettier/plugins/babel';
import * as prettierPluginEstree from 'prettier/plugins/estree';
import * as prettierPluginTypescript from 'prettier/plugins/typescript';

export type SupportedLanguage = 'javascript' | 'typescript' | 'python' | 'json' | 'sql';

interface FormatResult {
  success: boolean;
  code: string;
  error?: string;
}

/**
 * Format code according to language-specific conventions
 */
export async function formatCode(
  code: string,
  language: SupportedLanguage
): Promise<FormatResult> {
  try {
    switch (language) {
      case 'javascript':
        return await formatJavaScript(code);
      case 'typescript':
        return await formatTypeScript(code);
      case 'python':
        return formatPython(code);
      case 'json':
        return await formatJSON(code);
      case 'sql':
        return formatSQL(code);
      default:
        // Return trimmed code for unsupported languages
        return { success: true, code: code.trim() };
    }
  } catch (error) {
    return {
      success: false,
      code: code,
      error: error instanceof Error ? error.message : 'Unknown formatting error',
    };
  }
}

/**
 * Format JavaScript code using Prettier
 */
async function formatJavaScript(code: string): Promise<FormatResult> {
  try {
    const formatted = await prettier.format(code, {
      parser: 'babel',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      plugins: [prettierPluginBabel, prettierPluginEstree as any],
      semi: true,
      singleQuote: true,
      tabWidth: 2,
      trailingComma: 'es5',
      printWidth: 80,
      bracketSpacing: true,
      arrowParens: 'always',
    });
    return { success: true, code: formatted.trim() };
  } catch (error) {
    return {
      success: false,
      code: code,
      error: error instanceof Error ? error.message : 'JavaScript formatting failed',
    };
  }
}

/**
 * Format TypeScript code using Prettier
 */
async function formatTypeScript(code: string): Promise<FormatResult> {
  try {
    const formatted = await prettier.format(code, {
      parser: 'typescript',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      plugins: [prettierPluginTypescript, prettierPluginEstree as any],
      semi: true,
      singleQuote: true,
      tabWidth: 2,
      trailingComma: 'es5',
      printWidth: 80,
      bracketSpacing: true,
      arrowParens: 'always',
    });
    return { success: true, code: formatted.trim() };
  } catch (error) {
    return {
      success: false,
      code: code,
      error: error instanceof Error ? error.message : 'TypeScript formatting failed',
    };
  }
}

/**
 * Format Python code (basic indentation and cleanup)
 * Note: Full Python formatting would require a Python-specific formatter
 */
function formatPython(code: string): FormatResult {
  try {
    const lines = code.split('\n');
    let indentLevel = 0;
    const formattedLines: string[] = [];
    const indentSize = 4;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      
      // Skip empty lines but preserve them
      if (line === '') {
        formattedLines.push('');
        continue;
      }

      // Decrease indent before these keywords
      if (
        line.startsWith('elif ') ||
        line.startsWith('else:') ||
        line.startsWith('except') ||
        line.startsWith('finally:') ||
        line.startsWith('except:')
      ) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      // Handle closing brackets/parens that decrease indent
      const closingCount = (line.match(/^[\)\]\}]+/g) || []).join('').length;
      if (closingCount > 0 && line.match(/^[\)\]\}]/)) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      // Add proper indentation
      const indentedLine = ' '.repeat(indentLevel * indentSize) + line;
      formattedLines.push(indentedLine);

      // Increase indent after these patterns
      if (
        line.endsWith(':') ||
        line.endsWith('(') ||
        line.endsWith('[') ||
        line.endsWith('{') ||
        line.endsWith('\\')
      ) {
        indentLevel++;
      }

      // Decrease indent for return/break/continue/pass/raise (they end the block context)
      // but only if next line starts a new block
    }

    // Clean up multiple consecutive blank lines
    let result = formattedLines.join('\n');
    result = result.replace(/\n{3,}/g, '\n\n');
    
    return { success: true, code: result.trim() };
  } catch (error) {
    return {
      success: false,
      code: code,
      error: error instanceof Error ? error.message : 'Python formatting failed',
    };
  }
}

/**
 * Format JSON code using Prettier
 */
async function formatJSON(code: string): Promise<FormatResult> {
  try {
    // First try to parse as JSON to validate
    JSON.parse(code);
    
    const formatted = await prettier.format(code, {
      parser: 'json',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      plugins: [prettierPluginBabel, prettierPluginEstree as any],
      tabWidth: 2,
      printWidth: 80,
    });
    return { success: true, code: formatted.trim() };
  } catch (error) {
    return {
      success: false,
      code: code,
      error: error instanceof Error ? error.message : 'JSON formatting failed - invalid JSON',
    };
  }
}

/**
 * Format SQL code (basic formatting)
 */
function formatSQL(code: string): FormatResult {
  try {
    // SQL keywords to uppercase
    const keywords = [
      'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER',
      'ON', 'AS', 'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'INSERT', 'INTO',
      'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'INDEX', 'DROP', 'ALTER',
      'ADD', 'COLUMN', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'NOT', 'NULL', 'UNIQUE',
      'DEFAULT', 'CHECK', 'IN', 'LIKE', 'BETWEEN', 'IS', 'EXISTS', 'CASE', 'WHEN', 'THEN',
      'ELSE', 'END', 'ASC', 'DESC', 'DISTINCT', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX',
      'UNION', 'ALL', 'INTERSECT', 'EXCEPT', 'WITH', 'AS', 'RECURSIVE',
    ];

    let formatted = code;

    // Uppercase keywords (word boundary matching)
    keywords.forEach((keyword) => {
      const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
      formatted = formatted.replace(regex, keyword);
    });

    // Add newlines before major clauses
    const newlineKeywords = [
      'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'JOIN', 'LEFT JOIN', 'RIGHT JOIN',
      'INNER JOIN', 'OUTER JOIN', 'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT',
      'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
    ];

    newlineKeywords.forEach((keyword) => {
      const regex = new RegExp(`\\s+${keyword}\\b`, 'gi');
      formatted = formatted.replace(regex, `\n${keyword}`);
    });

    // Clean up multiple spaces
    formatted = formatted.replace(/  +/g, ' ');
    
    // Clean up multiple newlines
    formatted = formatted.replace(/\n{3,}/g, '\n\n');

    // Indent continuation lines
    const lines = formatted.split('\n');
    const formattedLines = lines.map((line, index) => {
      const trimmed = line.trim();
      if (index === 0) return trimmed;
      
      // Indent non-major clauses
      if (!newlineKeywords.some(kw => trimmed.toUpperCase().startsWith(kw))) {
        return '  ' + trimmed;
      }
      return trimmed;
    });

    return { success: true, code: formattedLines.join('\n').trim() };
  } catch (error) {
    return {
      success: false,
      code: code,
      error: error instanceof Error ? error.message : 'SQL formatting failed',
    };
  }
}
