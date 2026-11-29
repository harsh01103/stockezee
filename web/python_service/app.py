from fastapi import FastAPI, HTTPException
from pydantic import BaseModel
import fitz  # PyMuPDF
import requests
import os
import tempfile
import re
from urllib.parse import urlparse

app = FastAPI(title="Deep Indian Equity Research - DocIntel Microservice")

class DocumentRequest(BaseModel):
    url: str
    symbol: str

class ExtractedFact(BaseModel):
    metric: str
    value: str
    period: str
    confidence: float
    excerpt: str

class DocumentResponse(BaseModel):
    symbol: str
    facts: list[ExtractedFact]
    raw_text_length: int

def download_pdf(url: str, temp_path: str):
    parsed = urlparse(url)
    hosts = ('nseindia.com', 'nseindia.in', 'bseindia.com')
    host = parsed.hostname or ''
    if parsed.scheme != 'https' or parsed.port not in (443, None) or not any(host == h or host.endswith('.' + h) for h in hosts):
        raise ValueError("Expected an HTTPS exchange attachment")
    with requests.get(url, headers={'User-Agent': 'Mozilla/5.0'}, stream=True, timeout=15, allow_redirects=False) as response:
        if response.status_code != 200:
            raise ValueError(f"Exchange attachment returned HTTP {response.status_code}")
        with open(temp_path, 'wb') as f:
            for chunk in response.iter_content(chunk_size=8192):
                if f.tell() + len(chunk) > 25 * 1024 * 1024:
                    raise ValueError("Attachment exceeds 25 MB")
                f.write(chunk)

def extract_facts_from_text(text: str) -> list[ExtractedFact]:
    facts = []
    text = " ".join(text.split())
    # A topic mention can appear in a disclaimer or a negative statement.
    for metric, pattern in [
        ("GUIDANCE_MENTIONED", r"\b(guidance|outlook)\b"),
        ("CAPEX_MENTIONED", r"\b(capex|capital expenditure|capacity expansion)\b"),
    ]:
        match = re.search(pattern, text, re.I)
        if not match:
            continue
        facts.append(ExtractedFact(
            metric=metric, value="Mentioned", period="Unspecified", confidence=0.85,
            excerpt=text[max(0, match.start()-75):match.end()+100],
        ))
        
    # 3. Revenue extraction (e.g. "Revenue grew 20% YoY")
    rev_match = re.search(r'\brevenue (?:grew|increased|up) (?:by )?(\d+(?:\.\d+)?\s*%) (?:yoy|year-on-year)\b', text, re.I)
    if rev_match:
        facts.append(ExtractedFact(
            metric="REVENUE_GROWTH_YOY",
            value=rev_match.group(1),
            period="CURRENT",
            confidence=0.90,
            excerpt=rev_match.group(0),
        ))
        
    return facts

@app.get("/health")
def health():
    return {"service": "research-pdf", "status": "ok"}

@app.post("/extract", response_model=DocumentResponse)
def extract_document(req: DocumentRequest):
    temp_fd, temp_path = tempfile.mkstemp(suffix=".pdf")
    os.close(temp_fd)
    
    try:
        download_pdf(req.url, temp_path)
        
        # Fast text extraction using PyMuPDF
        with fitz.open(temp_path) as doc:
            full_text = "\n".join(page.get_text() for page in doc)
        
        facts = extract_facts_from_text(full_text)
        
        return DocumentResponse(
            symbol=req.symbol,
            facts=facts,
            raw_text_length=len(full_text)
        )
        
    except Exception as e:
        raise HTTPException(status_code=500, detail=str(e))
    finally:
        if os.path.exists(temp_path):
            os.remove(temp_path)

if __name__ == "__main__":
    import uvicorn
    uvicorn.run(app, host="127.0.0.1", port=8000)
