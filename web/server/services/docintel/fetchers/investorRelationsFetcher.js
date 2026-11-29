import { fetchFilings } from './exchangeFetcher.js';

/** Issuer reports and presentations filed through the exchange. */
export async function fetchIRDocuments(symbol, exchange) {
    const filings = await fetchFilings(symbol, exchange);
    return filings.filter(doc => ['ANNUAL_REPORT', 'QUARTERLY_REPORT', 'PRESENTATION', 'TRANSCRIPT'].includes(doc.origin_type));
}
