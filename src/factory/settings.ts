import { readFile } from 'node:fs/promises';
import { type Document, isScalar, isSeq, parseDocument } from 'yaml';
import { FACTORY_FILE, factoryFile } from '../ingest/factory.ts';

const INTEGER = /^[+-]?[0-9]+$/;

export class FactorySettingsError extends Error {}

export interface FactorySettings {
  text(key: string): string | undefined;
  requireText(key: string): string;
  flag(key: string): boolean | undefined;
  integer(key: string): number | undefined;
  list(key: string): unknown[] | undefined;
  requireFlag(key: string): boolean;
}

function valueAt(document: Document, key: string): unknown {
  return document.getIn(key.split('.'));
}

function missing(key: string): FactorySettingsError {
  return new FactorySettingsError(`${FACTORY_FILE} has no ${key}`);
}

function settingsOf(document: Document): FactorySettings {
  const text = (key: string): string | undefined => {
    const value = valueAt(document, key);
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    return value.trim();
  };
  const flag = (key: string): boolean | undefined => {
    const value = valueAt(document, key);
    return typeof value === 'boolean' ? value : undefined;
  };
  const integer = (key: string): number | undefined => {
    const node: unknown = document.getIn(key.split('.'), true);
    if (!isScalar(node) || typeof node.value !== 'number') return undefined;
    return INTEGER.test(node.source ?? '') ? node.value : undefined;
  };
  const list = (key: string): unknown[] | undefined => {
    const value = valueAt(document, key);
    return isSeq(value) ? value.toJSON() : undefined;
  };
  return {
    text,
    integer,
    list,
    requireText: (key) => {
      const value = text(key);
      if (value === undefined) throw missing(key);
      return value;
    },
    flag,
    requireFlag: (key) => {
      const value = flag(key);
      if (value === undefined) throw missing(key);
      return value;
    },
  };
}

export async function readFactorySettings(
  root: string,
): Promise<FactorySettings> {
  let source: string;
  try {
    source = await readFile(factoryFile(root), 'utf8');
  } catch {
    throw new FactorySettingsError(`${FACTORY_FILE} not found`);
  }
  return parseFactorySettings(source);
}

export function parseFactorySettings(source: string): FactorySettings {
  const document = parseDocument(source);
  if (document.errors.length > 0) {
    throw new FactorySettingsError(`${FACTORY_FILE} is not valid YAML`);
  }
  return settingsOf(document);
}
