export declare const PUBLIC_SOURCES: string[];
export declare const PUBLISHED_PATH: string;
export declare function readSource(root: string, name: string): { id: string; task: string; roles: string[] }[];
export declare function adminLeaks(map: { entries: unknown[] }, adminEntries?: unknown[]): string[];
export declare function buildPublicMap(root: string): string;
