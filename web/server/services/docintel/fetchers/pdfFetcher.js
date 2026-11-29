import { fetchFilings } from './exchangeFetcher.js';

export async function fetchPDFDocuments(symbol, exchange) {
    const filings = await fetchFilings(symbol, exchange);
    return filings.filter(doc => /\.pdf(?:$|[?#])/i.test(doc.url));
}
