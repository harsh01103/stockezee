// Run with node e2e/research.live.ts from web/app. Uses the project's local auth mode.
import assert from 'node:assert/strict';
import { chromium } from '@playwright/test';
import express from '../../server/node_modules/express/index.js';
import { createServer } from 'vite';
import { seedAuth } from './helpers.ts';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';

// This read-only check must never claim a job from a shared worker queue.
process.env.REDIS_URL = 'redis://127.0.0.1:1';
const archive=await mkdtemp(join(tmpdir(),'research-browser-'));
process.env.EQUITY_PICKS_DIR=archive;
const {default: router} = await import('../../server/routes/research.js');
const app = express();
app.use((req, res, next) => req.method === 'GET' ? next() : res.sendStatus(405));
app.use('/api/research', router);
const vite = await createServer({ server:{middlewareMode:true, proxy:{}},
    define:{'import.meta.env.VITE_SUPABASE_URL':JSON.stringify(''), 'import.meta.env.VITE_SUPABASE_ANON_KEY':JSON.stringify('')},
    logLevel:'error' });
app.use(vite.middlewares);
const server = app.listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const browser = await chromium.launch({ channel: process.env.CHROME_CHANNEL || 'chrome' });
try {
    const page = await browser.newPage();
    await seedAuth(page);
    const errors: string[] = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:' + server.address().port + '/#/research');
    const section = page.getByRole('region', {name:'Price research'});
    await section.getByRole('heading', {name:'NIFTY 50',exact:true}).waitFor().catch(async err => {
        console.error('Page headings',await page.getByRole('heading').allTextContents(), 'alerts',await page.getByRole('alert').allTextContents(),errors);
        throw err;
    });
    await section.getByLabel(/NSE ticker/).fill('RELIANCE');
    const response = page.waitForResponse(r => r.url().endsWith('/api/research/brief/RELIANCE'));
    await section.getByRole('button', {name:'Analyze'}).click();
    const brief = await (await response).json();
    await section.getByRole('heading', {name:'RELIANCE.NS'}).waitFor();
    const decision = section.getByRole('region',{name:'Trend and trade decision'});
    await decision.getByRole('heading',{name:brief.assessment.direction,exact:true}).waitFor();
    await decision.getByText(/Five-session directional confidence/).waitFor();
    await decision.getByText('Trend evidence and sample period').click();
    await decision.getByText(/Close versus 20-session average/).waitFor();
    if (brief.assessment.scenario && !brief.stale) {
        await decision.getByText('Estimate cash-equity position size').click();
        await decision.getByLabel(/Available cash/).fill('100000');
        await decision.getByLabel(/Loss budget/).fill('500');
        await decision.getByLabel(/Round-trip costs/).fill('1');
        const plan = brief.assessment.scenario;
        const shares = Math.floor(Math.min(100000/(plan.entry+1),500/(plan.riskPerUnit+1)));
        await decision.getByText(new RegExp(shares+' whole shares')).waitFor();
    }
    assert.ok(brief.sessions >= 21);
    assert.ok(brief.observations.some((o:{label:string}) => o.label === 'Relative strength'));
    assert.ok(brief.documents?.length, 'No Reliance filing available to verify today');
    await section.getByRole('button',{name:'News & filings'}).click();
    await section.getByRole('heading',{name:'News and market drivers'}).waitFor();
    await section.getByRole('link', {name:brief.documents[0].title, exact:true}).first().waitFor();
    await page.getByRole('button',{name:'Exchange board'}).click();
    const board = page.getByRole('region',{name:'Exchange market board'});
    await board.getByLabel('Exchange',{exact:true}).selectOption('BSE');
    const search=board.getByRole('combobox',{name:'Find an exchange listing'});
    await search.fill('500325');
    await board.getByRole('option',{name:/RELIANCE.*BSE/i}).first().waitFor();
    const selected = page.waitForResponse(r=>r.url().endsWith('/api/research/snapshot/RELIANCE.BO'));
    const bseBrief=page.waitForResponse(r=>r.url().endsWith('/api/research/brief/RELIANCE.BO'));
    await search.press('ArrowDown');
    await search.press('Enter');
    const listing = await (await selected).json();
    assert.equal(listing.venue,'BSE');
    assert.equal(listing.code,'500325');
    assert.ok(listing.quote?.last>0 && Date.parse(listing.quote.asOf)>0);
    assert.ok(listing.intraday?.bars>0 && Date.parse(listing.intraday.referenceAsOf)>0);
    const bseStudy=await (await bseBrief).json();
    assert.ok(bseStudy.sessions>=55 && bseStudy.assessment?.direction,'Missing BSE daily trend history');
    await section.getByRole('heading',{name:'RELIANCE.BO',exact:true}).waitFor();
    await section.getByRole('button',{name:'Session & valuation'}).click();
    await section.getByText('Earnings power and margin of safety').waitFor();
    await page.getByRole('button',{name:'Saved scans'}).click();
    await page.getByRole('heading',{name:'Saved end-of-day scans'}).waitFor();
    await page.getByRole('button',{name:'Current market'}).click();
    await page.getByRole('button',{name:'Model picks',exact:true}).click();
    const rankings=page.getByRole('region',{name:'Model picks'});
    await rankings.getByRole('heading',{name:/Bullish · \d+ of 20/}).waitFor({timeout:360000});
    await rankings.getByRole('button',{name:'Long-term investment'}).click();
    await rankings.getByText(/highest-turnover eligible issuers/).waitFor();
    const topPick=rankings.locator('ol button').first();
    if (await topPick.count()) {
        const listed=/ · (\S+) \((NSE|BSE)\)$/.exec(await topPick.innerText());
        assert.ok(listed,'Ranked row must identify its symbol and exchange');
        const ticker=listed[1]+(listed[2]==='NSE'?'.NS':'.BO');
        const next=page.waitForResponse(r=>r.url().endsWith('/api/research/snapshot/'+encodeURIComponent(ticker)) && r.ok());
        await topPick.click();
        const data=await (await next).json();
        await section.getByRole('heading',{name:data.ticker,exact:true}).waitFor();
    }
    const lookup=section.getByRole('combobox',{name:/NSE ticker/});
    await lookup.fill('mahind');
    const option=section.getByRole('option',{name:/MAHINDRA/i}).first();
    await option.waitFor();
    await lookup.press('Escape');
    await option.waitFor({state:'hidden'});
    assert.deepEqual(errors, []);
    console.log(JSON.stringify({symbol:brief.symbol, asOf:brief.asOf, sessions:brief.sessions,
        direction:brief.assessment.direction, confidence:brief.assessment.confidence,
        financialsAvailable:Boolean(brief.financials), filings:brief.documents.map((d:{title:string;date:string})=>[d.title,d.date])}));
} finally {
    await browser.close();
    await vite.close();
    server.close();
    await rm(archive,{recursive:true,force:true});
}
