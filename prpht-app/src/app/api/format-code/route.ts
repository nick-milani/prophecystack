/**
 * POST /api/format-code
 *
 * Server-side code formatting using Prettier.
 * Avoids browser bundling issues with Prettier plugins.
 */

import { NextRequest, NextResponse } from 'next/server';
import * as prettier from 'prettier';

type SupportedLanguage = 'javascript' | 'typescript' | 'python' | 'json' | 'sql';

interface FormatRequest {
  code: string;
  language: SupportedLanguage;
}

export async function POST(request: NextRequest) {
  try {
    const body: FormatRequest = await request.json();
    const { code, language } = body;

    if (!code || !language) {
      return NextResponse.json(
        { success: false, error: 'Missing code or language' },
        { status: 400 }
      );
    }

    const result = await formatCode(code, language);
    return NextResponse.json(result);
  } catch (error) {
    console.error('[format-code] Error:', error);
    return NextResponse.json(
      { success: false, code: '', error: 'Formatting failed' },
      { status: 500 }
    );
  }
}

async function formatCode(
  code: string,
  language: SupportedLanguage
): Promise<{ success: boolean; code: string; error?: string }> {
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

async function formatJavaScript(code: string) {
  try {
    const formatted = await prettier.format(code, {
      parser: 'babel',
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

async function formatTypeScript(code: string) {
  try {
    const formatted = await prettier.format(code, {
      parser: 'typescript',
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

function formatPython(code: string) {
  try {
    const lines = code.split('\n');
    let indentLevel = 0;
    const formattedLines: string[] = [];
    const indentSize = 4;

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();

      if (line === '') {
        formattedLines.push('');
        continue;
      }

      if (
        line.startsWith('elif ') ||
        line.startsWith('else:') ||
        line.startsWith('except') ||
        line.startsWith('finally:') ||
        line.startsWith('except:')
      ) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      const closingCount = (line.match(/^[\)\]\}]+/g) || []).join('').length;
      if (closingCount > 0 && line.match(/^[\)\]\}]/)) {
        indentLevel = Math.max(0, indentLevel - 1);
      }

      const indentedLine = ' '.repeat(indentLevel * indentSize) + line;
      formattedLines.push(indentedLine);

      if (
        line.endsWith(':') ||
        line.endsWith('(') ||
        line.endsWith('[') ||
        line.endsWith('{') ||
        line.endsWith('\\')
      ) {
        indentLevel++;
      }
    }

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

async function formatJSON(code: string) {
  try {
    JSON.parse(code); // Validate first
    const formatted = await prettier.format(code, {
      parser: 'json',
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

function formatSQL(code: string) {
  try {
    const keywords = [
      'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'JOIN', 'LEFT', 'RIGHT', 'INNER', 'OUTER',
      'ON', 'AS', 'ORDER', 'BY', 'GROUP', 'HAVING', 'LIMIT', 'OFFSET', 'INSERT', 'INTO',
      'VALUES', 'UPDATE', 'SET', 'DELETE', 'CREATE', 'TABLE', 'INDEX', 'DROP', 'ALTER',
      'ADD', 'COLUMN', 'PRIMARY', 'KEY', 'FOREIGN', 'REFERENCES', 'NOT', 'NULL', 'UNIQUE',
      'DEFAULT', 'CHECK', 'IN', 'LIKE', 'BETWEEN', 'IS', 'EXISTS', 'CASE', 'WHEN', 'THEN',
      'ELSE', 'END', 'ASC', 'DESC', 'DISTINCT', 'COUNT', 'SUM', 'AVG', 'MIN', 'MAX',
      'UNION', 'ALL', 'INTERSECT', 'EXCEPT', 'WITH', 'RECURSIVE',
    ];

    let formatted = code;

    keywords.forEach((keyword) => {
      const regex = new RegExp(`\\b${keyword}\\b`, 'gi');
      formatted = formatted.replace(regex, keyword);
    });

    const newlineKeywords = [
      'SELECT', 'FROM', 'WHERE', 'AND', 'OR', 'JOIN', 'LEFT JOIN', 'RIGHT JOIN',
      'INNER JOIN', 'OUTER JOIN', 'ORDER BY', 'GROUP BY', 'HAVING', 'LIMIT',
      'INSERT INTO', 'VALUES', 'UPDATE', 'SET', 'DELETE FROM',
    ];

    newlineKeywords.forEach((keyword) => {
      const regex = new RegExp(`\\s+${keyword}\\b`, 'gi');
      formatted = formatted.replace(regex, `\n${keyword}`);
    });

    formatted = formatted.replace(/  +/g, ' ');
    formatted = formatted.replace(/\n{3,}/g, '\n\n');

    const lines = formatted.split('\n');
    const formattedLines = lines.map((line, index) => {
      const trimmed = line.trim();
      if (index === 0) return trimmed;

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
