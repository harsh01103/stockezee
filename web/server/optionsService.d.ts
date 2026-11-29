// Type declarations for the JavaScript options service (server/optionsService.js).
// Kept deliberately loose: the runtime payloads are produced by the broker feed.
/* eslint-disable @typescript-eslint/no-explicit-any */
export function searchOptionUnderlyings(query: string, instruments: any[]): any[];
export function resolveUnderlying(symbol: string, instruments: any[]): any;
export function getOptionsDashboard(symbol: string, instruments: any[], runtimeAccessToken?: string): Promise<any>;
export function getOptionChain(symbol: string, expiry: string | undefined, instruments: any[], runtimeAccessToken?: string): Promise<any>;
export function getOptionChainLtp(symbol: string, expiry: string | undefined, instruments: any[], runtimeAccessToken?: string): Promise<any>;
export function buildAnalytics(rows: any[]): any;
export function getIntradayChart(symbol: string, instruments: any[], runtimeAccessToken?: string, opts?: { instrumentKey?: string }): Promise<any>;
