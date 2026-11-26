import { File, Paths } from 'expo-file-system';

export function readLocalValue(key: string): string | null {
  try {
    const file = new File(Paths.document, key);
    return file.exists ? file.textSync() : null;
  } catch {
    return null;
  }
}

export function writeLocalValue(key: string, value: string): void {
  try {
    new File(Paths.document, key).writeSync(value);
  } catch (error) {
    console.warn('Unable to save local Samo settings', error);
  }
}
